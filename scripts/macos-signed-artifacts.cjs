#!/usr/bin/env node
'use strict'

/**
 * Helpers for the signed macOS DesktopX workflow.
 *
 * Usage:
 *   node scripts/macos-signed-artifacts.cjs check-app-update <appPath> <expectedUrl> <upstreamRoot>
 *   node scripts/macos-signed-artifacts.cjs prepare-feed <artifactsDir> <feedDir> <version> <expectedBaseUrl> <upstreamRoot>
 */

const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

function fail(message) {
  console.error(`macos-signed-artifacts: ${message}`)
  process.exit(1)
}

function loadYaml(upstreamRoot) {
  if (!upstreamRoot) fail('upstream root is required')
  const root = path.resolve(upstreamRoot)
  const candidates = [
    path.join(root, 'package.json'),
    path.join(root, 'apps', 'desktop', 'package.json'),
  ]
  for (const base of candidates) {
    try {
      return createRequire(base)('js-yaml')
    } catch {}
  }
  fail(`cannot resolve js-yaml from ${root}; run pnpm install in the upstream checkout first`)
}

function readYaml(yaml, file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    fail(`cannot read ${file}: ${error.message}`)
  }
  try {
    return yaml.load(text)
  } catch (error) {
    fail(`invalid YAML in ${file}: ${error.message}`)
  }
}

function assertRegularFile(file, label) {
  let stat
  try {
    stat = fs.statSync(file)
  } catch {
    fail(`${label} missing: ${file}`)
  }
  if (!stat.isFile() || stat.size === 0) fail(`${label} missing or empty: ${file}`)
}

function checkAppUpdate(argv) {
  const [appPath, expectedUrl, upstreamRoot] = argv
  if (!appPath || !expectedUrl || !upstreamRoot) {
    fail('usage: check-app-update <appPath> <expectedUrl> <upstreamRoot>')
  }
  const yaml = loadYaml(upstreamRoot)
  const file = path.join(appPath, 'Contents', 'Resources', 'app-update.yml')
  assertRegularFile(file, 'app-update.yml')
  const config = readYaml(yaml, file)
  if (config?.provider !== 'generic' || config?.url !== expectedUrl || config?.channel !== 'stable') {
    fail(`app-update.yml does not match the signed staging feed: ${JSON.stringify(config)}`)
  }
  if (typeof config.updaterCacheDirName !== 'string' || config.updaterCacheDirName.length === 0) {
    fail('app-update.yml has no updaterCacheDirName')
  }
  console.log(`app-update.yml OK: ${JSON.stringify(config)}`)
}

function prepareFeed(argv) {
  const [artifactsDir, feedDir, version, expectedBaseUrl, upstreamRoot] = argv
  if (!artifactsDir || !feedDir || !version || !expectedBaseUrl || !upstreamRoot) {
    fail('usage: prepare-feed <artifactsDir> <feedDir> <version> <expectedBaseUrl> <upstreamRoot>')
  }
  const yaml = loadYaml(upstreamRoot)
  const yamlFile = path.join(artifactsDir, 'stable-mac.yml')
  assertRegularFile(yamlFile, 'stable-mac.yml')
  const metadata = readYaml(yaml, yamlFile)
  if (metadata?.version !== version) {
    fail(`stable-mac.yml version ${metadata?.version} does not equal ${version}`)
  }
  if (!Array.isArray(metadata.files) || metadata.files.length === 0) {
    fail('stable-mac.yml has no files list')
  }
  for (const entry of metadata.files) {
    if (typeof entry?.sha512 !== 'string' || entry.sha512.length === 0) {
      fail('stable-mac.yml has a file entry without sha512')
    }
  }
  let base
  try {
    base = new URL(expectedBaseUrl.endsWith('/') ? expectedBaseUrl : `${expectedBaseUrl}/`)
  } catch {
    fail(`invalid feed base URL: ${expectedBaseUrl}`)
  }
  if (base.protocol !== 'https:') fail(`feed base URL must be HTTPS: ${expectedBaseUrl}`)

  const names = new Set(['stable-mac.yml'])
  const addName = (value, label) => {
    if (value === undefined || value === null) return
    if (typeof value !== 'string' || value.length === 0) fail(`invalid ${label} in stable-mac.yml`)
    let url
    try {
      url = new URL(value, base)
    } catch {
      fail(`invalid ${label} URL in stable-mac.yml: ${value}`)
    }
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || url.search !== '' || url.hash !== '') {
      fail(`stable-mac.yml ${label} escapes the configured feed base: ${value}`)
    }
    let name
    try {
      name = decodeURIComponent(url.pathname.slice(base.pathname.length))
    } catch {
      fail(`invalid URL encoding in stable-mac.yml: ${value}`)
    }
    if (!name || name.includes('/') || name === '.' || name === '..') {
      fail(`unexpected update artifact name in stable-mac.yml: ${value}`)
    }
    names.add(name)
  }
  for (const entry of metadata.files) addName(entry.url, 'files[].url')
  addName(metadata.path, 'path')

  for (const name of [...names]) {
    if (name === 'stable-mac.yml') continue
    const blockmap = `${name}.blockmap`
    if (fs.existsSync(path.join(artifactsDir, blockmap))) names.add(blockmap)
  }

  fs.mkdirSync(feedDir, { recursive: true })
  const summary = []
  for (const name of names) {
    const source = path.join(artifactsDir, name)
    assertRegularFile(source, `artifact referenced by stable-mac.yml`)
    const destination = path.join(feedDir, name)
    fs.copyFileSync(source, destination)
    summary.push(`${name} (${fs.statSync(destination).size} bytes)`)
  }
  console.log(`feed base: ${base.href}`)
  console.log(`feed files: ${summary.join(', ')}`)
}

const [command, ...argv] = process.argv.slice(2)
if (command === 'check-app-update') checkAppUpdate(argv)
else if (command === 'prepare-feed') prepareFeed(argv)
else fail('usage: macos-signed-artifacts.cjs <check-app-update|prepare-feed> ...')
