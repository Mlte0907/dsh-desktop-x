import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  CHECK_PATH,
  INSTALL_PATH,
  STATUS_PATH,
  apply,
  compareVersions,
  createRouteHandlers,
  createUpdateService,
  normalizeVersion,
  parseChecksum,
  parseReleaseFeed,
  readInstalledVersion,
  selectLatestRelease,
} from '../index.js'

const DMG_SHA = '9bc3ff5246035be91ca0482f0e97ff8637610b8f9d053f6f14d8aeb3712b9edb'

function makeAsset(version, overrides = {}) {
  const name = `deepseek-harness-${version}-mac-x64-unsigned.dmg`
  return {
    name,
    size: 311093073,
    browser_download_url: `https://github.com/Mlte0907/dsh-desktop-x/releases/download/dsh-v${version}/${name}`,
    digest: `sha256:${DMG_SHA}`,
    ...overrides,
  }
}

function makeRelease(version, overrides = {}) {
  const tag = `dsh-v${version}`
  const dmg = makeAsset(version)
  return {
    tag_name: tag,
    name: `DeepSeek Harness Desktop ${version}`,
    html_url: `https://github.com/Mlte0907/dsh-desktop-x/releases/tag/${tag}`,
    published_at: '2026-12-17T15:30:20Z',
    draft: false,
    prerelease: false,
    body: `Release notes for ${version}`,
    assets: [
      dmg,
      {
        name: `${dmg.name}.sha256`,
        size: 115,
        browser_download_url: `${dmg.browser_download_url}.sha256`,
        digest: `sha256:${'1'.repeat(64)}`,
      },
    ],
    ...overrides,
  }
}

function fakeResponse(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
  }
}

function fakeTextResponse(status, text, headers = new Headers()) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    text: async () => text,
    json: async () => JSON.parse(text),
  }
}

function makeFeedXml(entries) {
  const items = entries
    .map(
      (entry) =>
        `<entry>` +
        `<id>tag:github.com,2008:Repository/1476887716/${entry.tag}</id>` +
        `<updated>${entry.updated || '2026-12-17T15:46:44Z'}</updated>` +
        `<link rel="alternate" type="text/html" href="https://github.com/Mlte0907/dsh-desktop-x/releases/tag/${entry.tag}"/>` +
        `<title>${entry.title || `DeepSeek Harness Desktop ${entry.tag}`}</title>` +
        `<content type="html">${entry.content || `&lt;p&gt;Notes for ${entry.tag}&lt;/p&gt;`}</content>` +
        `</entry>`,
    )
    .join('')
  return `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom">${items}</feed>`
}

function tempInstall(t, version) {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-desktop-x-update-test-'))
  writeFileSync(
    join(directory, 'package.json'),
    JSON.stringify({ name: '@deepseek-ai/dsh', version }),
  )
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

function fakeRes() {
  return {
    headersSent: false,
    statusCode: null,
    body: null,
    writeHead(statusCode) {
      this.headersSent = true
      this.statusCode = statusCode
    },
    end(chunk) {
      this.body = JSON.parse(chunk)
    },
  }
}

test('normalizeVersion accepts DSH tags and strips leading prefixes', () => {
  assert.deepEqual(normalizeVersion('dsh-v0.3.0-rc.4'), {
    raw: '0.3.0-rc.4',
    major: 0,
    minor: 3,
    patch: 0,
    prerelease: ['rc', '4'],
  })
  assert.equal(normalizeVersion('v0.3.0').raw, '0.3.0')
  assert.equal(normalizeVersion(' 0.3.0-rc.3 ').raw, '0.3.0-rc.3')
  assert.equal(normalizeVersion('not-a-version'), null)
  assert.equal(normalizeVersion(null), null)
})

test('compareVersions orders rc, numeric identifiers and release versions', () => {
  assert.equal(compareVersions('0.3.0-rc.3', '0.3.0-rc.4'), -1)
  assert.equal(compareVersions('0.3.0-rc.4', '0.3.0-rc.3'), 1)
  assert.equal(compareVersions('0.3.0-rc.10', '0.3.0-rc.4'), 1)
  assert.equal(compareVersions('0.3.0-alpha.1', '0.3.0-rc.1'), -1)
  assert.equal(compareVersions('0.3.0', '0.3.0-rc.4'), 1)
  assert.equal(compareVersions('0.3.0-rc.4', '0.3.0-rc.4'), 0)
  assert.equal(compareVersions('0.2.1-rc.4', '0.3.0-rc.1'), -1)
})

test('readInstalledVersion uses DSH_INSTALL_DIR and has an argv fallback', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-desktop-x-update-install-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const installDir = join(root, 'node_modules', '@deepseek-ai', 'dsh')
  mkdirSync(installDir, { recursive: true })
  writeFileSync(
    join(installDir, 'package.json'),
    JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.3.0-rc.3' }),
  )

  assert.deepEqual(
    readInstalledVersion({ DSH_INSTALL_DIR: installDir }, []),
    { version: '0.3.0-rc.3', error: null },
  )
  assert.deepEqual(
    readInstalledVersion(
      {},
      [
        '--expose-internals',
        join(root, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'index.js'),
        root,
      ],
    ),
    { version: '0.3.0-rc.3', error: null },
  )
  assert.equal(readInstalledVersion({}, []).version, null)
})

test('selectLatestRelease skips drafts and Linux-only releases', () => {
  const releases = [
    makeRelease('0.3.0-rc.3'),
    makeRelease('0.3.0-rc.4'),
    makeRelease('0.3.0-rc.5', { draft: true }),
    makeRelease('0.3.0', {
      assets: [
        {
          name: 'deepseek-harness-0.3.0-linux-x86_64-unsigned.AppImage',
          browser_download_url: 'https://example.test/linux.AppImage',
        },
      ],
    }),
  ]
  const latest = selectLatestRelease(releases)
  assert.equal(latest.version, '0.3.0-rc.4')
  assert.equal(latest.tag, 'dsh-v0.3.0-rc.4')
  assert.equal(latest.asset.name, 'deepseek-harness-0.3.0-rc.4-mac-x64-unsigned.dmg')
  assert.equal(latest.asset.sha256, DMG_SHA)
  assert.equal(
    latest.asset.checksumUrl,
    'https://github.com/Mlte0907/dsh-desktop-x/releases/download/dsh-v0.3.0-rc.4/deepseek-harness-0.3.0-rc.4-mac-x64-unsigned.dmg.sha256',
  )
  assert.equal(latest.asset.size, 311093073)
  assert.equal(selectLatestRelease([]), null)
  assert.equal(selectLatestRelease(null), null)
})

test('parseReleaseFeed decodes entries, links and HTML notes', () => {
  const xml = makeFeedXml([
    {
      tag: 'dsh-v0.3.0-rc.4',
      title: 'DeepSeek Harness Desktop 0.3.0-rc.4',
      content: '&lt;p&gt;第一行&lt;/p&gt;&lt;p&gt;line &amp;amp; two&lt;/p&gt;',
    },
  ])
  const entries = parseReleaseFeed(xml)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].tag, 'dsh-v0.3.0-rc.4')
  assert.equal(entries[0].title, 'DeepSeek Harness Desktop 0.3.0-rc.4')
  assert.equal(
    entries[0].htmlUrl,
    'https://github.com/Mlte0907/dsh-desktop-x/releases/tag/dsh-v0.3.0-rc.4',
  )
  assert.equal(entries[0].notes, '第一行\nline & two')
  assert.equal(entries[0].updated, '2026-12-17T15:46:44Z')
  assert.equal(parseChecksum(`${DMG_SHA}  file.dmg\n`), DMG_SHA)
  assert.equal(parseChecksum('not a hash'), null)
  assert.deepEqual(parseReleaseFeed('not xml'), [])
})

test('createUpdateService reports an update and caches the GitHub request', async (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.3')
  let clock = 1_000_000
  let calls = 0
  const service = createUpdateService({
    env: { DSH_INSTALL_DIR: installDir },
    platform: 'darwin',
    arch: 'x64',
    feedUrl: null,
    now: () => clock,
    fetchImpl: async () => {
      calls += 1
      return fakeResponse(200, [makeRelease('0.3.0-rc.3'), makeRelease('0.3.0-rc.4')])
    },
  })

  const first = await service.status()
  assert.equal(first.supported, true)
  assert.equal(first.currentVersion, '0.3.0-rc.3')
  assert.equal(first.latest.version, '0.3.0-rc.4')
  assert.equal(first.updateAvailable, true)
  assert.equal(first.error, null)
  assert.equal(first.checkedAt, new Date(clock).toISOString())
  assert.equal(calls, 1)

  clock += 60_000
  const second = await service.status()
  assert.equal(second.updateAvailable, true)
  assert.equal(calls, 1)

  const forced = await service.check()
  assert.equal(forced.latest.version, '0.3.0-rc.4')
  assert.equal(calls, 2)
})

test('createUpdateService recognises an up-to-date install', async (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.4')
  const service = createUpdateService({
    env: { DSH_INSTALL_DIR: installDir },
    platform: 'darwin',
    arch: 'x64',
    feedUrl: null,
    fetchImpl: async () => fakeResponse(200, [makeRelease('0.3.0-rc.4')]),
  })
  const status = await service.status()
  assert.equal(status.updateAvailable, false)
  assert.equal(status.latest.version, '0.3.0-rc.4')
  assert.equal(status.error, null)
})

test('createUpdateService does not fetch on unsupported platforms', async () => {
  let calls = 0
  const service = createUpdateService({
    platform: 'linux',
    arch: 'x64',
    env: {},
    fetchImpl: async () => {
      calls += 1
      return fakeResponse(200, [])
    },
  })
  const status = await service.status()
  assert.equal(status.supported, false)
  assert.equal(status.platform, 'linux')
  assert.equal(status.latest, null)
  assert.equal(calls, 0)
})

test('createUpdateService exposes HTTP errors and keeps the last good data', async (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.3')
  let responseMode = 'ok'
  const service = createUpdateService({
    env: { DSH_INSTALL_DIR: installDir },
    platform: 'darwin',
    arch: 'x64',
    feedUrl: null,
    fetchImpl: async () => {
      if (responseMode === 'http-error') {
        return fakeResponse(403, { message: 'API rate limit exceeded' })
      }
      if (responseMode === 'network-error') throw new Error('offline')
      return fakeResponse(200, [makeRelease('0.3.0-rc.4')])
    },
  })

  const ok = await service.check()
  assert.equal(ok.updateAvailable, true)
  assert.equal(ok.error, null)

  responseMode = 'http-error'
  const httpError = await service.check()
  assert.equal(httpError.error.code, 'http')
  assert.match(httpError.error.message, /HTTP 403/)
  assert.equal(httpError.latest.version, '0.3.0-rc.4')
  assert.equal(httpError.updateAvailable, true)

  responseMode = 'network-error'
  const networkError = await service.check()
  assert.equal(networkError.error.code, 'network')
  assert.equal(networkError.latest.version, '0.3.0-rc.4')
})

test('createUpdateService reads the releases feed and skips releases without an Intel DMG', async (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.3')
  const feedUrl = 'https://feed.test/releases.atom'
  const assetBase = 'https://assets.test/releases/download'
  const xml = makeFeedXml([
    { tag: 'dsh-v0.3.0-rc.4', updated: '2026-12-17T15:46:44Z' },
    { tag: 'dsh-v0.3.0-rc.5', updated: '2026-12-18T01:00:00Z' },
  ])
  const calls = []
  const fetchImpl = async (url, options = {}) => {
    const method = options.method || 'GET'
    calls.push(`${method} ${url}`)
    if (url === feedUrl) return fakeTextResponse(200, xml)
    if (url.endsWith('dsh-v0.3.0-rc.5/deepseek-harness-0.3.0-rc.5-mac-x64-unsigned.dmg.sha256')) {
      return fakeTextResponse(404, 'missing')
    }
    if (url.endsWith('dsh-v0.3.0-rc.4/deepseek-harness-0.3.0-rc.4-mac-x64-unsigned.dmg.sha256')) {
      return fakeTextResponse(
        200,
        `${DMG_SHA}  deepseek-harness-0.3.0-rc.4-mac-x64-unsigned.dmg\n`,
      )
    }
    if (method === 'HEAD' && url.endsWith('dsh-v0.3.0-rc.4/deepseek-harness-0.3.0-rc.4-mac-x64-unsigned.dmg')) {
      return fakeTextResponse(200, '', new Headers({ 'content-length': '311093073' }))
    }
    return fakeTextResponse(404, 'missing')
  }
  const service = createUpdateService({
    env: { DSH_INSTALL_DIR: installDir },
    platform: 'darwin',
    arch: 'x64',
    fetchImpl,
    feedUrl,
    assetBase,
  })
  const status = await service.status()
  assert.equal(status.error, null)
  assert.equal(status.updateAvailable, true)
  assert.notEqual(status.checkedAt, null)
  assert.equal(status.latest.version, '0.3.0-rc.4')
  assert.equal(status.latest.tag, 'dsh-v0.3.0-rc.4')
  assert.equal(status.latest.asset.sha256, DMG_SHA)
  assert.equal(status.latest.asset.size, 311093073)
  assert.equal(status.latest.asset.name, 'deepseek-harness-0.3.0-rc.4-mac-x64-unsigned.dmg')
  assert.equal(
    status.latest.asset.browserDownloadUrl,
    `${assetBase}/dsh-v0.3.0-rc.4/deepseek-harness-0.3.0-rc.4-mac-x64-unsigned.dmg`,
  )
  assert.equal(status.latest.releaseNotes, 'Notes for dsh-v0.3.0-rc.4')
  assert.ok(calls.includes(`GET ${feedUrl}`))
  // A missing checksum no longer skips the release immediately; it probes the
  // DMG with HEAD and only then skips it when that asset is also absent.
  assert.ok(calls.some((call) => call.startsWith('HEAD') && call.includes('rc.5')))
  assert.ok(!calls.some((call) => call.includes('api.github.com')))
})

test('createUpdateService still offers a release when only the checksum asset is missing', async (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.3')
  const feedUrl = 'https://feed.test/releases.atom'
  const xml = makeFeedXml([{ tag: 'dsh-v0.3.0-rc.4' }])
  const fetchImpl = async (url, options = {}) => {
    if (url === feedUrl) return fakeTextResponse(200, xml)
    if (url.endsWith('.sha256')) return fakeTextResponse(404, 'missing')
    if ((options.method || 'GET') === 'HEAD' && url.endsWith('.dmg')) {
      return fakeTextResponse(200, '', new Headers({ 'content-length': '311093073' }))
    }
    return fakeTextResponse(404, 'missing')
  }
  const service = createUpdateService({
    env: { DSH_INSTALL_DIR: installDir },
    platform: 'darwin',
    arch: 'x64',
    fetchImpl,
    feedUrl,
    assetBase: 'https://assets.test/releases/download',
  })
  const status = await service.check()
  assert.equal(status.error, null)
  assert.equal(status.updateAvailable, true)
  assert.equal(status.latest.version, '0.3.0-rc.4')
  assert.equal(status.latest.asset.sha256, null)
  assert.equal(status.latest.asset.size, 311093073)
})

test('createUpdateService returns a timeout when a response body stalls', async (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.3')
  const service = createUpdateService({
    env: { DSH_INSTALL_DIR: installDir },
    platform: 'darwin',
    arch: 'x64',
    timeoutMs: 60,
    overallTimeoutMs: 15,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: () => new Promise(() => {}),
      json: () => new Promise(() => {}),
    }),
  })
  const status = await service.check()
  assert.equal(status.error.code, 'timeout')
  assert.equal(status.latest, null)
})

test('createUpdateService falls back to the releases API when the feed fails', async (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.3')
  const service = createUpdateService({
    env: { DSH_INSTALL_DIR: installDir },
    platform: 'darwin',
    arch: 'x64',
    fetchImpl: async (url) => {
      if (url.endsWith('/releases.atom')) return fakeTextResponse(500, 'feed unavailable')
      return fakeResponse(200, [makeRelease('0.3.0-rc.4')])
    },
  })
  const status = await service.check()
  assert.equal(status.error, null)
  assert.equal(status.updateAvailable, true)
  assert.equal(status.latest.version, '0.3.0-rc.4')
})

test('route handlers enforce methods and return service snapshots', async () => {
  let statusCalls = 0
  let checkCalls = 0
  const snapshot = { supported: true, updateAvailable: true }
  const handlers = createRouteHandlers({
    async status() {
      statusCalls += 1
      return snapshot
    },
    async check() {
      checkCalls += 1
      return { ...snapshot, checked: true }
    },
  })

  const getRes = fakeRes()
  await handlers.status({ method: 'GET' }, getRes)
  assert.equal(getRes.statusCode, 200)
  assert.equal(getRes.body.ok, true)
  assert.equal(getRes.body.updateAvailable, true)
  assert.equal(statusCalls, 1)

  const checkRes = fakeRes()
  await handlers.check({ method: 'POST' }, checkRes)
  assert.equal(checkRes.statusCode, 200)
  assert.equal(checkRes.body.checked, true)
  assert.equal(checkCalls, 1)

  const wrongMethod = fakeRes()
  await handlers.status({ method: 'POST' }, wrongMethod)
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.body.ok, false)
})

test('install route accepts GET/POST and rejects other methods', async () => {
  let starts = 0
  let gets = 0
  const handlers = createRouteHandlers(
    {},
    {
      async start() {
        starts += 1
        return { phase: 'downloading', version: '0.3.0-rc.4', downloadedBytes: 0 }
      },
      async getState() {
        gets += 1
        return { phase: 'idle' }
      },
    },
  )

  const getRes = fakeRes()
  await handlers.install({ method: 'GET' }, getRes)
  assert.equal(getRes.statusCode, 200)
  assert.equal(getRes.body.ok, true)
  assert.equal(getRes.body.install.phase, 'idle')
  assert.equal(gets, 1)

  const blockedRes = fakeRes()
  await handlers.install({ method: 'POST', headers: {} }, blockedRes)
  assert.equal(blockedRes.statusCode, 403)
  assert.equal(blockedRes.body.ok, false)
  assert.equal(starts, 0)

  const postRes = fakeRes()
  await handlers.install(
    { method: 'POST', headers: { 'x-dsh-update-intent': '1' } },
    postRes,
  )
  assert.equal(postRes.statusCode, 200)
  assert.equal(postRes.body.ok, true)
  assert.equal(postRes.body.install.phase, 'downloading')
  assert.equal(starts, 1)

  const wrong = fakeRes()
  await handlers.install({ method: 'PUT' }, wrong)
  assert.equal(wrong.statusCode, 405)
  assert.equal(wrong.body.ok, false)
  assert.equal(starts, 1)
  assert.equal(gets, 1)
})

test('apply registers the three exact routes and releases them on cleanup', (t) => {
  const installDir = tempInstall(t, '0.3.0-rc.3')
  const previous = process.env.DSH_INSTALL_DIR
  process.env.DSH_INSTALL_DIR = installDir
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_INSTALL_DIR
    else process.env.DSH_INSTALL_DIR = previous
  })

  const routes = []
  const cleanups = []
  const cleanupsRun = []
  const fakeCtx = {
    webServer: {
      register(options) {
        routes.push(options)
        return () => cleanupsRun.push(options.path)
      },
    },
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
    logger: { info() {}, warn() {} },
  }

  apply(fakeCtx)
  assert.deepEqual(
    routes.map((route) => route.path),
    [STATUS_PATH, CHECK_PATH, INSTALL_PATH],
  )
  assert.equal(routes.length, 3)
  assert.equal(cleanups.length, 1)

  cleanups[0]()
  assert.deepEqual(cleanupsRun, [STATUS_PATH, CHECK_PATH, INSTALL_PATH])
})
