import { spawn as nodeSpawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  accessSync,
  chmodSync,
  constants as fsConstants,
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const USER_AGENT = 'dsh-desktop-x-update/0.2.0'
const CACHE_NAME = 'dsh-desktop-x-update'
const ACTIVE_PHASES = new Set([
  'downloading',
  'verifying',
  'preparing',
  'quitting',
  'installing',
])
const HELPER_PHASES = new Set(['verifying', 'preparing', 'quitting', 'installing', 'done', 'error'])
const PERSISTED_ERROR_MAX_AGE_MS = 24 * 60 * 60 * 1000
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000

function codedError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function cleanField(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim()
}

export function isInstallPhaseActive(phase) {
  return ACTIVE_PHASES.has(phase)
}

/**
 * Electron's packaged executable lives at
 * <name>.app/Contents/MacOS/<binary>. Return the bundle path for that layout.
 * DMG/translocated paths are not safe targets for in-place replacement.
 */
export function findAppBundle(execPath) {
  if (typeof execPath !== 'string') return null
  const marker = '.app/Contents/MacOS/'
  const index = execPath.indexOf(marker)
  if (index === -1) return null
  const appPath = execPath.slice(0, index + 4)
  if (!appPath.endsWith('.app')) return null
  if (appPath.includes('/Volumes/') || appPath.includes('/AppTranslocation/')) return null
  return appPath
}

/** Parse the simple key=value file written by install-mac.sh. */
export function parseInstallResult(value) {
  if (typeof value !== 'string') return null
  const fields = {}
  for (const line of value.split(/\r?\n/)) {
    const match = /^([a-z_]+)=(.*)$/.exec(line)
    if (match) fields[match[1]] = match[2]
  }
  if (!fields.phase || !HELPER_PHASES.has(fields.phase)) return null
  return {
    phase: fields.phase,
    version: fields.version || null,
    code: fields.code || null,
    message: fields.message || null,
    updatedAt: fields.updated_at && Number.isFinite(Number(fields.updated_at))
      ? Number(fields.updated_at) * 1000
      : null,
  }
}

export async function sha256File(filePath) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filePath)) hash.update(chunk)
  return hash.digest('hex')
}

function readResultFile(resultFile) {
  try {
    const stats = statSync(resultFile)
    if (!stats.isFile()) return null
    const parsed = parseInstallResult(readFileSync(resultFile, 'utf8'))
    if (!parsed) return null
    return { ...parsed, fileMtimeMs: stats.mtimeMs }
  } catch {
    return null
  }
}

function writeResultFile(resultFile, fields) {
  const lines = [
    `phase=${cleanField(fields.phase)}`,
    `version=${cleanField(fields.version)}`,
    `updated_at=${Math.floor(fields.nowMs / 1000)}`,
  ]
  if (fields.code) lines.push(`code=${cleanField(fields.code)}`)
  if (fields.message) lines.push(`message=${cleanField(fields.message)}`)
  const temporary = `${resultFile}.tmp-${process.pid}`
  writeFileSync(temporary, `${lines.join('\n')}\n`, { mode: 0o600 })
  renameSync(temporary, resultFile)
}

function errorInfo(code, message) {
  return { code: code || 'install-failed', message: message || 'The update install failed.' }
}

function helperEnvironment(source = process.env) {
  const env = { ...source }
  for (const key of Object.keys(env)) {
    if (
      key.startsWith('DSH_') ||
      key.startsWith('ELECTRON_') ||
      key === 'NODE_OPTIONS'
    ) {
      delete env[key]
    }
  }
  return env
}

/**
 * Download and install one release into the packaged Desktop app.
 * The Host plugin owns this service; it returns immediately from start() and
 * exposes progress through getState(). The actual swap happens in a detached
 * helper after the app has exited, so the Host's lifetime is not required.
 */
export function createInstallerService(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis)
  const spawnImpl = options.spawnImpl ?? nodeSpawn
  const now = options.now ?? (() => Date.now())
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const execPath = options.execPath ?? process.execPath
  const appPid = Number(options.appPid ?? process.ppid)
  const hostPid = Number(options.hostPid ?? process.pid)
  const pluginDir = options.pluginDir ?? fileURLToPath(new URL('.', import.meta.url))
  const cacheDir =
    options.cacheDir ?? join(homedir(), 'Library', 'Caches', CACHE_NAME)
  const logsDir =
    options.logsDir ?? join(homedir(), 'Library', 'Logs', CACHE_NAME)
  const resultFile = options.resultFile ?? join(cacheDir, 'install-result.env')
  const helperDir = join(cacheDir, 'helper')
  const helperScript = options.helperScript ?? join(pluginDir, 'helper', 'install-mac.sh')
  const quitTool = options.quitTool ?? join(pluginDir, 'helper', 'dsh-desktop-x-quit')
  const getUpdateState = options.getUpdateState ?? (() => ({ supported: false }))
  const isAlive =
    options.isAlive ??
    ((pid) => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    })
  const downloadTimeoutMs = options.downloadTimeoutMs ?? DOWNLOAD_TIMEOUT_MS
  const logger = options.logger ?? { info() {}, warn() {} }

  let state = {
    phase: 'idle',
    version: null,
    downloadedBytes: 0,
    totalBytes: 0,
    error: null,
    startedAt: null,
    updatedAt: null,
  }
  let helperPid = null
  let helperStartedAt = null
  let jobAbort = null
  let startPending = null
  let disposed = false

  // A helper error written after the previous app quit is loaded once so the
  // relaunched app can show why the one-click update failed.
  try {
    if (existsSync(resultFile)) {
      const parsed = parseInstallResult(readFileSync(resultFile, 'utf8'))
      if (parsed) {
        const stats = statSync(resultFile)
        if (parsed.phase === 'error' && now() - stats.mtimeMs <= PERSISTED_ERROR_MAX_AGE_MS) {
          state = {
            phase: 'error',
            version: parsed.version,
            downloadedBytes: 0,
            totalBytes: 0,
            error: errorInfo(parsed.code, parsed.message),
            startedAt: null,
            updatedAt: parsed.updatedAt ?? stats.mtimeMs,
          }
          unlinkSync(resultFile)
        } else if (parsed.phase === 'done') {
          unlinkSync(resultFile)
        }
      }
    }
  } catch {
    // A corrupt or locked result file must not prevent the plugin from loading.
  }

  function snapshot() {
    return {
      ...state,
      error: state.error ? { ...state.error } : null,
    }
  }

  function setState(patch) {
    state = { ...state, ...patch, updatedAt: now() }
  }

  function refreshFromHelper() {
    if (state.phase === 'downloading' || state.phase === 'idle' || state.phase === 'error' || state.phase === 'done') {
      return
    }
    const parsed = readResultFile(resultFile)
    if (parsed) {
      if (parsed.version && state.version && parsed.version !== state.version) {
        return
      }
      if (parsed.phase === 'error') {
        state = {
          ...state,
          phase: 'error',
          error: errorInfo(parsed.code, parsed.message),
          updatedAt: parsed.updatedAt ?? parsed.fileMtimeMs,
        }
        helperPid = null
        return
      }
      if (parsed.phase === 'done') {
        state = {
          ...state,
          phase: 'done',
          error: null,
          updatedAt: parsed.updatedAt ?? parsed.fileMtimeMs,
        }
        helperPid = null
        return
      }
      if (ACTIVE_PHASES.has(parsed.phase) && parsed.phase !== state.phase) {
        setState({ phase: parsed.phase })
      }
    }
    if (
      helperPid !== null &&
      helperStartedAt !== null &&
      now() - helperStartedAt > 2000 &&
      !isAlive(helperPid) &&
      isInstallPhaseActive(state.phase)
    ) {
      state = {
        ...state,
        phase: 'error',
        error: errorInfo(
          'helper-exited',
          'The installer helper exited without reporting a result.',
        ),
        updatedAt: now(),
      }
      helperPid = null
    }
  }

  async function getState() {
    refreshFromHelper()
    return snapshot()
  }

  function failStart(code, message, version = null) {
    state = {
      phase: 'error',
      version,
      downloadedBytes: 0,
      totalBytes: 0,
      error: errorInfo(code, message),
      startedAt: now(),
      updatedAt: now(),
    }
    helperPid = null
    helperStartedAt = null
    return snapshot()
  }

  async function downloadArtifact(url, temporaryPath, expectedSha256, asset, externalSignal) {
    if (typeof fetchImpl !== 'function') {
      throw codedError('download-failed', 'No fetch implementation is available.')
    }
    const controller = new AbortController()
    const onExternalAbort = () => controller.abort()
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort()
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
    const timer = setTimeout(() => controller.abort(), downloadTimeoutMs)
    let downloaded = 0
    const hash = createHash('sha256')
    try {
      const response = await fetchImpl(url, {
        headers: {
          Accept: 'application/octet-stream',
          'User-Agent': USER_AGENT,
        },
        signal: controller.signal,
      })
      if (!response || !response.ok) {
        let detail = ''
        try {
          const raw = await response.text()
          detail = raw.replace(/\s+/g, ' ').trim().slice(0, 200)
        } catch {
          detail = ''
        }
        throw codedError(
          'download-failed',
          `The release download returned HTTP ${response?.status ?? 'error'}${detail ? `: ${detail}` : ''}.`,
        )
      }
      if (!response.body) {
        throw codedError('download-failed', 'The release download had no response body.')
      }
      const declaredSize = Number(response.headers?.get?.('content-length'))
      if (Number.isFinite(declaredSize) && declaredSize > 0) state.totalBytes = declaredSize

      await pipeline(
        Readable.fromWeb(response.body),
        new Transform({
          transform(chunk, _encoding, callback) {
            hash.update(chunk)
            downloaded += chunk.length
            state.downloadedBytes = downloaded
            state.updatedAt = now()
            callback(null, chunk)
          },
        }),
        createWriteStream(temporaryPath, { flags: 'wx', mode: 0o600 }),
      )
    } catch (error) {
      try {
        if (existsSync(temporaryPath)) unlinkSync(temporaryPath)
      } catch {
        // Ignore cleanup errors after a failed download.
      }
      if (controller.signal.aborted) {
        if (externalSignal?.aborted) throw codedError('aborted', 'The update was cancelled.')
        throw codedError('download-failed', 'The update download timed out.')
      }
      if (error?.code) throw error
      throw codedError('download-failed', error?.message || 'The update download failed.')
    } finally {
      clearTimeout(timer)
      externalSignal?.removeEventListener('abort', onExternalAbort)
    }

    const actualSha256 = hash.digest('hex')
    const size = statSync(temporaryPath).size
    if (actualSha256 !== expectedSha256) {
      try {
        unlinkSync(temporaryPath)
      } catch {
        // Ignore; the job still reports the checksum failure.
      }
      throw codedError('hash-mismatch', 'The downloaded DMG SHA-256 does not match the release checksum.')
    }
    if (
      Number.isFinite(asset.size) &&
      asset.size > 0 &&
      size !== asset.size
    ) {
      try {
        unlinkSync(temporaryPath)
      } catch {
        // Ignore; the job still reports the size mismatch.
      }
      throw codedError('size-mismatch', 'The downloaded DMG size does not match the release metadata.')
    }
    state.downloadedBytes = size
    if (!Number.isFinite(state.totalBytes) || state.totalBytes <= 0) state.totalBytes = size
    state.updatedAt = now()
  }

  async function runJob({ latest, appPath, appPid: targetPid, expectedSha256, downloadUrl }) {
    const assetName = basename(latest.asset.name)
    const dmgPath = join(cacheDir, assetName)
    const temporaryPath = `${dmgPath}.part-${process.pid}-${now()}`
    const helperScriptPath = join(helperDir, 'install-mac.sh')
    const quitToolPath = join(helperDir, 'dsh-desktop-x-quit')
    const logFile = join(logsDir, 'install.log')

    try {
      mkdirSync(helperDir, { recursive: true, mode: 0o700 })
      copyFileSync(helperScript, helperScriptPath)
      chmodSync(helperScriptPath, 0o700)
      copyFileSync(quitTool, quitToolPath)
      chmodSync(quitToolPath, 0o700)

      try {
        for (const entry of readdirSync(cacheDir)) {
          if (entry.includes('.part-') || (entry.endsWith('.dmg') && entry !== assetName)) {
            try {
              unlinkSync(join(cacheDir, entry))
            } catch {
              // A stale cache entry is not worth failing this attempt over.
            }
          }
        }
      } catch {
        // The cache directory was created above; an unreadable entry is ignored.
      }

      let needsDownload = true
      if (existsSync(dmgPath)) {
        try {
          const existingStats = statSync(dmgPath)
          const existingSha = await sha256File(dmgPath)
          const expectedSize = Number.isFinite(latest.asset.size) && latest.asset.size > 0
            ? latest.asset.size
            : existingStats.size
          if (existingStats.size === expectedSize && existingSha === expectedSha256) {
            needsDownload = false
            state.downloadedBytes = existingStats.size
            state.totalBytes = expectedSize
            setState({ phase: 'verifying' })
          } else {
            unlinkSync(dmgPath)
          }
        } catch {
          try {
            unlinkSync(dmgPath)
          } catch {
            // Fall through to a fresh download.
          }
        }
      }

      if (needsDownload) {
        setState({ phase: 'downloading', downloadedBytes: 0 })
        await downloadArtifact(downloadUrl, temporaryPath, expectedSha256, latest.asset, jobAbort?.signal)
        renameSync(temporaryPath, dmgPath)
      }

      writeResultFile(resultFile, {
        phase: 'preparing',
        version: latest.version,
        nowMs: now(),
      })
      setState({ phase: 'preparing' })

      const args = [
        helperScriptPath,
        '--app', appPath,
        '--pid', String(targetPid),
        '--host-pid', String(hostPid),
        '--dmg', dmgPath,
        '--version', latest.version,
        '--sha256', expectedSha256,
        '--result', resultFile,
        '--log', logFile,
        '--quit-tool', quitToolPath,
        '--cache-dir', cacheDir,
      ]
      const child = spawnImpl('/bin/bash', args, {
        detached: true,
        stdio: 'ignore',
        cwd: cacheDir,
        env: helperEnvironment(),
      })
      if (!child || typeof child.pid !== 'number') {
        throw codedError('helper-failed', 'The installer helper could not be started.')
      }
      helperPid = child.pid
      helperStartedAt = now()
      child.unref?.()
      child.on?.('error', (error) => {
        logger.warn?.(`[dsh-desktop-x-update] installer helper error: ${error?.message || String(error)}`)
      })
    } catch (error) {
      try {
        if (existsSync(temporaryPath)) unlinkSync(temporaryPath)
      } catch {
        // Ignore cleanup failures here; the job error is the important result.
      }
      if (disposed && error?.code === 'aborted') return
      throw error
    }
  }

  async function startUnlocked() {
    if (disposed) return snapshot()
    refreshFromHelper()
    if (isInstallPhaseActive(state.phase)) return snapshot()

    let update
    try {
      update = await getUpdateState()
    } catch (error) {
      return failStart('update-unavailable', error?.message || 'Could not read update information.')
    }
    if (disposed) return snapshot()
    const latest = update?.latest
    const version = latest?.version ?? null
    if (platform !== 'darwin' || arch !== 'x64') {
      return failStart('unsupported-install', 'One-click install is supported only on macOS Intel (x64).', version)
    }
    if (!update?.supported) {
      return failStart('unsupported-install', 'This DSH build is not supported for one-click install.', version)
    }
    if (!latest || update.updateAvailable !== true) {
      return failStart('no-update', 'No newer release is available.', version)
    }

    const expectedSha256 = typeof latest.asset?.sha256 === 'string'
      ? latest.asset.sha256.toLowerCase()
      : ''
    if (!/^[0-9a-f]{64}$/.test(expectedSha256)) {
      return failStart('no-checksum', 'The release does not provide a SHA-256 checksum.', version)
    }
    let downloadUrl
    try {
      downloadUrl = new URL(latest.asset?.browserDownloadUrl)
      if (downloadUrl.protocol !== 'https:' || downloadUrl.hostname !== 'github.com') {
        return failStart('unsupported-install', 'The update URL is not a GitHub release asset.', version)
      }
    } catch {
      return failStart('unsupported-install', 'The update URL is invalid.', version)
    }

    const appPath = options.appPath ?? findAppBundle(execPath)
    if (
      !appPath ||
      !appPath.endsWith('.app') ||
      appPath.includes('/Volumes/') ||
      appPath.includes('/AppTranslocation/') ||
      !existsSync(appPath)
    ) {
      return failStart('unsupported-install', 'The installed app bundle could not be located safely.', version)
    }
    if (!Number.isInteger(appPid) || appPid <= 1 || !isAlive(appPid)) {
      return failStart('unsupported-install', 'The running DSH application process was not found.', version)
    }
    try {
      accessSync(dirname(appPath), fsConstants.W_OK)
      accessSync(appPath, fsConstants.R_OK)
    } catch {
      return failStart('permission-denied', 'The app directory is not writable by this user.', version)
    }
    if (!existsSync(helperScript) || !existsSync(quitTool)) {
      return failStart('helper-missing', 'The installer helper files are missing from the plugin.', version)
    }
    if (typeof fetchImpl !== 'function') {
      return failStart('download-failed', 'No fetch implementation is available.', version)
    }
    try {
      mkdirSync(cacheDir, { recursive: true, mode: 0o700 })
      mkdirSync(logsDir, { recursive: true })
    } catch (error) {
      return failStart('permission-denied', error?.message || 'The update cache directory is not writable.', version)
    }
    try {
      unlinkSync(resultFile)
    } catch {
      // No old result file.
    }

    helperPid = null
    helperStartedAt = null
    jobAbort = new AbortController()
    state = {
      phase: 'downloading',
      version: latest.version,
      downloadedBytes: 0,
      totalBytes: Number.isFinite(latest.asset.size) ? latest.asset.size : 0,
      error: null,
      startedAt: now(),
      updatedAt: now(),
    }
    void runJob({
      latest,
      appPath,
      appPid,
      expectedSha256,
      downloadUrl: downloadUrl.toString(),
    })
      .catch((error) => {
        if (!disposed) {
          state = {
            ...state,
            phase: 'error',
            error: errorInfo(error?.code, error?.message),
            updatedAt: now(),
          }
          helperPid = null
        }
      })
      .finally(() => {
        jobAbort = null
      })
    return snapshot()
  }

  async function start() {
    if (disposed) return snapshot()
    refreshFromHelper()
    if (isInstallPhaseActive(state.phase)) return snapshot()
    if (startPending) return startPending
    startPending = (async () => {
      try {
        return await startUnlocked()
      } finally {
        startPending = null
      }
    })()
    return startPending
  }

  return {
    getState,
    start,
    dispose() {
      disposed = true
      try {
        jobAbort?.abort()
      } catch {
        // The download may already have finished.
      }
    },
  }
}
