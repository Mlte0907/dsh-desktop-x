import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  createInstallerService,
  findAppBundle,
  isInstallPhaseActive,
  parseInstallResult,
  sha256File,
} from '../installer.js'

const VERSION = '0.3.0-rc.4'
const ASSET_NAME = `deepseek-harness-${VERSION}-mac-x64-unsigned.dmg`

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

function tempLayout(t) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-desktop-x-update-installer-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const appPath = join(root, 'Applications', 'DeepSeek Harness.app')
  mkdirSync(appPath, { recursive: true })
  const cacheDir = join(root, 'cache')
  const logsDir = join(root, 'logs')
  return { root, appPath, cacheDir, logsDir }
}

function updateWith(payload, assetOverrides = {}) {
  const hash = sha256(payload)
  return {
    supported: true,
    currentVersion: '0.3.0-rc.3',
    updateAvailable: true,
    latest: {
      tag: 'dsh-v0.3.0-rc.4',
      version: VERSION,
      name: 'DeepSeek Harness Desktop 0.3.0-rc.4',
      htmlUrl: 'https://github.com/Mlte0907/dsh-desktop-x/releases/tag/dsh-v0.3.0-rc.4',
      publishedAt: null,
      prerelease: false,
      releaseNotes: '',
      asset: {
        name: ASSET_NAME,
        browserDownloadUrl: `https://github.com/Mlte0907/dsh-desktop-x/releases/download/dsh-v0.3.0-rc.4/${ASSET_NAME}`,
        size: payload.length,
        sha256: hash,
        digest: `sha256:${hash}`,
        checksumName: `${ASSET_NAME}.sha256`,
        checksumUrl: `https://github.com/Mlte0907/dsh-desktop-x/releases/download/dsh-v0.3.0-rc.4/${ASSET_NAME}.sha256`,
        ...assetOverrides,
      },
    },
  }
}

function downloadResponse(payload) {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(payload))
      controller.close()
    },
  })
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-length': String(payload.length) }),
    body,
    text: async () => payload.toString('utf8'),
  }
}

function makeService(layout, update, fetchImpl, spawnImpl) {
  return createInstallerService({
    cacheDir: layout.cacheDir,
    logsDir: layout.logsDir,
    appPath: layout.appPath,
    appPid: process.pid,
    hostPid: process.pid,
    getUpdateState: () => update,
    fetchImpl,
    spawnImpl,
  })
}

function spySpawn() {
  const calls = []
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, options })
    return {
      pid: process.pid,
      unref() {},
      on() {},
    }
  }
  return { calls, spawnImpl }
}

async function waitFor(predicate, timeoutMs = 2000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) return true
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  return false
}

test('findAppBundle accepts packaged app layouts and rejects unsafe paths', () => {
  assert.equal(
    findAppBundle('/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'),
    '/Applications/DeepSeek Harness.app',
  )
  assert.equal(
    findAppBundle('/Volumes/DeepSeek Harness/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'),
    null,
  )
  assert.equal(findAppBundle('/usr/local/bin/node'), null)
  assert.equal(findAppBundle(null), null)
})

test('parseInstallResult and install phase helpers handle helper output', () => {
  const parsed = parseInstallResult(
    'phase=error\nversion=0.3.0-rc.4\nupdated_at=1766100000\ncode=quit-timeout\nmessage=DSH did not exit\n',
  )
  assert.equal(parsed.phase, 'error')
  assert.equal(parsed.version, '0.3.0-rc.4')
  assert.equal(parsed.code, 'quit-timeout')
  assert.equal(parsed.message, 'DSH did not exit')
  assert.equal(parsed.updatedAt, 1766100000 * 1000)
  assert.equal(parseInstallResult('phase=unknown\n'), null)
  assert.equal(parseInstallResult('not a result'), null)
  assert.equal(isInstallPhaseActive('downloading'), true)
  assert.equal(isInstallPhaseActive('error'), false)
  assert.equal(isInstallPhaseActive('done'), false)
})

test('sha256File hashes a file', async (t) => {
  const layout = tempLayout(t)
  const file = join(layout.root, 'payload.bin')
  writeFileSync(file, 'hello')
  assert.equal(await sha256File(file), sha256(Buffer.from('hello')))
})

test('installer downloads, verifies, and spawns the detached helper', async (t) => {
  const layout = tempLayout(t)
  const payload = Buffer.from('fake-dmg-payload')
  const update = updateWith(payload)
  let fetchCalls = 0
  const spawn = spySpawn()
  const service = makeService(
    layout,
    update,
    async () => {
      fetchCalls += 1
      return downloadResponse(payload)
    },
    spawn.spawnImpl,
  )
  t.after(() => service.dispose())

  const initial = await service.start()
  assert.equal(initial.phase, 'downloading')
  assert.equal(await waitFor(() => spawn.calls.length === 1), true)

  const state = await service.getState()
  assert.equal(fetchCalls, 1)
  assert.ok(['preparing', 'quitting'].includes(state.phase))
  assert.equal(state.error, null)
  assert.equal(state.version, VERSION)
  assert.equal(state.downloadedBytes, payload.length)

  const call = spawn.calls[0]
  assert.equal(call.command, '/bin/bash')
  assert.equal(call.args[0], join(layout.cacheDir, 'helper', 'install-mac.sh'))
  assert.equal(call.options.detached, true)
  assert.equal(call.options.stdio, 'ignore')
  assert.equal(
    Object.keys(call.options.env).some(
      (key) => key.startsWith('DSH_') || key.startsWith('ELECTRON_'),
    ),
    false,
  )
  for (const [flag, value] of [
    ['--app', layout.appPath],
    ['--pid', String(process.pid)],
    ['--host-pid', String(process.pid)],
    ['--version', VERSION],
    ['--sha256', sha256(payload)],
    ['--result', join(layout.cacheDir, 'install-result.env')],
    ['--log', join(layout.logsDir, 'install.log')],
    ['--quit-tool', join(layout.cacheDir, 'helper', 'dsh-desktop-x-quit')],
    ['--cache-dir', layout.cacheDir],
  ]) {
    const index = call.args.indexOf(flag)
    assert.notEqual(index, -1, `missing ${flag}`)
    assert.equal(call.args[index + 1], value)
  }

  const dmgPath = join(layout.cacheDir, ASSET_NAME)
  assert.equal(readFileSync(dmgPath).equals(payload), true)
  assert.equal(existsSync(join(layout.cacheDir, 'helper', 'dsh-desktop-x-quit')), true)
  assert.equal(existsSync(join(layout.cacheDir, 'helper', 'install-mac.sh')), true)
  assert.equal(
    readFileSync(join(layout.cacheDir, 'install-result.env'), 'utf8').includes('phase=preparing'),
    true,
  )
  assert.deepEqual(
    readdirSync(layout.cacheDir).filter((name) => name.includes('.part-')),
    [],
  )
})

test('installer refuses a download whose SHA-256 does not match', async (t) => {
  const layout = tempLayout(t)
  const payload = Buffer.from('tampered-payload')
  const update = updateWith(payload, { sha256: '0'.repeat(64) })
  const spawn = spySpawn()
  const service = makeService(
    layout,
    update,
    async () => downloadResponse(payload),
    spawn.spawnImpl,
  )
  t.after(() => service.dispose())

  await service.start()
  assert.equal(await waitFor(async () => (await service.getState()).phase === 'error'), true)
  const state = await service.getState()
  assert.equal(state.error.code, 'hash-mismatch')
  assert.equal(spawn.calls.length, 0)
  assert.equal(existsSync(join(layout.cacheDir, ASSET_NAME)), false)
  assert.deepEqual(
    readdirSync(layout.cacheDir).filter((name) => name.includes('.part-')),
    [],
  )
})

test('installer refuses to start without a release checksum', async (t) => {
  const layout = tempLayout(t)
  const payload = Buffer.from('fake-dmg-payload')
  const update = updateWith(payload, { sha256: null })
  let fetchCalls = 0
  const spawn = spySpawn()
  const service = makeService(
    layout,
    update,
    async () => {
      fetchCalls += 1
      return downloadResponse(payload)
    },
    spawn.spawnImpl,
  )
  t.after(() => service.dispose())

  const state = await service.start()
  assert.equal(state.phase, 'error')
  assert.equal(state.error.code, 'no-checksum')
  assert.equal(fetchCalls, 0)
  assert.equal(spawn.calls.length, 0)
})

test('installer reuses a previously verified DMG without downloading again', async (t) => {
  const layout = tempLayout(t)
  const payload = Buffer.from('cached-fake-dmg-payload')
  mkdirSync(layout.cacheDir, { recursive: true })
  writeFileSync(join(layout.cacheDir, ASSET_NAME), payload)
  const update = updateWith(payload)
  let fetchCalls = 0
  const spawn = spySpawn()
  const service = makeService(
    layout,
    update,
    async () => {
      fetchCalls += 1
      return downloadResponse(payload)
    },
    spawn.spawnImpl,
  )
  t.after(() => service.dispose())

  await service.start()
  assert.equal(await waitFor(() => spawn.calls.length === 1), true)
  assert.equal(fetchCalls, 0)
  assert.equal(existsSync(join(layout.cacheDir, ASSET_NAME)), true)
})

test('concurrent start calls share one in-flight install attempt', async (t) => {
  const layout = tempLayout(t)
  const payload = Buffer.from('concurrent-fake-dmg')
  const update = updateWith(payload)
  let fetchCalls = 0
  const spawn = spySpawn()
  const service = createInstallerService({
    cacheDir: layout.cacheDir,
    logsDir: layout.logsDir,
    appPath: layout.appPath,
    appPid: process.pid,
    hostPid: process.pid,
    getUpdateState: async () => {
      await new Promise((resolve) => setTimeout(resolve, 25))
      return update
    },
    fetchImpl: async () => {
      fetchCalls += 1
      return downloadResponse(payload)
    },
    spawnImpl: spawn.spawnImpl,
  })
  t.after(() => service.dispose())

  const [first, second] = await Promise.all([service.start(), service.start()])
  assert.ok(['downloading', 'preparing', 'verifying'].includes(first.phase))
  assert.ok(['downloading', 'preparing', 'verifying'].includes(second.phase))
  assert.equal(await waitFor(() => spawn.calls.length === 1), true)
  assert.equal(spawn.calls.length, 1)
  assert.equal(fetchCalls, 1)
})
