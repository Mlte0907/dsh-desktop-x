import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createInstallerService } from './installer.js'

const REPO_OWNER = 'Mlte0907'
const REPO_NAME = 'dsh-desktop-x'
const PLUGIN_VERSION = '0.2.0'
const USER_AGENT = `dsh-desktop-x-update/${PLUGIN_VERSION}`
const CHECK_TTL_MS = 6 * 60 * 60 * 1000
const ERROR_TTL_MS = 60 * 1000
const REQUEST_TIMEOUT_MS = 15 * 1000
const OVERALL_CHECK_TIMEOUT_MS = 45 * 1000
const MAX_FEED_CANDIDATES = 5
const RELEASE_NOTES_LIMIT = 8000

export const STATUS_PATH = '/api/dsh-desktop-x-update/status'
export const CHECK_PATH = '/api/dsh-desktop-x-update/check'
export const INSTALL_PATH = '/api/dsh-desktop-x-update/install'

export const inject = ['webServer']

function codedError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function toErrorInfo(error) {
  if (error && typeof error === 'object') {
    return {
      code: typeof error.code === 'string' ? error.code : 'unknown',
      message: typeof error.message === 'string' ? error.message : String(error),
    }
  }
  return { code: 'unknown', message: String(error) }
}

/**
 * Parse a DSH/upstream version without requiring a semver dependency.
 * Tags such as "dsh-v0.3.0-rc.4" and "v0.3.0" are accepted.
 */
export function normalizeVersion(raw) {
  if (typeof raw !== 'string') return null
  const value = raw.trim().replace(/^dsh-v/i, '').replace(/^v/i, '')
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value)
  if (!match) return null
  return {
    raw: value,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  }
}

/**
 * Compare two SemVer values, including prerelease ordering.
 * Returns -1, 0 or 1. Invalid inputs throw a TypeError.
 */
export function compareVersions(left, right) {
  const a = typeof left === 'string' ? normalizeVersion(left) : left
  const b = typeof right === 'string' ? normalizeVersion(right) : right
  if (!a || !b) throw new TypeError('Invalid semantic version')

  for (const field of ['major', 'minor', 'patch']) {
    if (a[field] !== b[field]) return a[field] > b[field] ? 1 : -1
  }

  const ap = a.prerelease
  const bp = b.prerelease
  if (ap.length === 0 && bp.length === 0) return 0
  if (ap.length === 0) return 1
  if (bp.length === 0) return -1

  const count = Math.max(ap.length, bp.length)
  for (let index = 0; index < count; index += 1) {
    const ai = ap[index]
    const bi = bp[index]
    if (ai === undefined) return -1
    if (bi === undefined) return 1
    if (ai === bi) continue
    const aNumeric = /^\d+$/.test(ai)
    const bNumeric = /^\d+$/.test(bi)
    if (aNumeric && bNumeric) {
      const delta = Number(ai) - Number(bi)
      if (delta !== 0) return delta > 0 ? 1 : -1
      continue
    }
    if (aNumeric) return -1
    if (bNumeric) return 1
    return ai > bi ? 1 : -1
  }
  return 0
}

function findMacIntelDmg(release) {
  const assets = Array.isArray(release?.assets) ? release.assets : []
  return (
    assets.find(
      (asset) =>
        asset &&
        typeof asset.name === 'string' &&
        /mac-x64/i.test(asset.name) &&
        /\.dmg$/i.test(asset.name) &&
        typeof asset.browser_download_url === 'string',
    ) || null
  )
}

function versionFromAssetName(name) {
  if (typeof name !== 'string') return null
  const match = /^deepseek-harness-(.+?)-mac-x64/i.exec(name)
  return match ? normalizeVersion(match[1]) : null
}

function releaseCandidate(release) {
  if (!release || typeof release !== 'object' || release.draft === true) return null
  const asset = findMacIntelDmg(release)
  if (!asset) return null
  const version = normalizeVersion(release.tag_name) || versionFromAssetName(asset.name)
  if (!version) return null
  return { release, asset, version }
}

function digestSha256(value) {
  if (typeof value !== 'string') return null
  const match = /^sha256:([a-f0-9]{64})$/i.exec(value.trim())
  return match ? match[1].toLowerCase() : null
}

function formattedRelease(candidate) {
  const { release, asset, version } = candidate
  const assets = Array.isArray(release.assets) ? release.assets : []
  const checksum = assets.find((item) => item?.name === `${asset.name}.sha256`) || null
  const rawNotes = typeof release.body === 'string' ? release.body : ''
  const truncated = rawNotes.length > RELEASE_NOTES_LIMIT

  return {
    tag: typeof release.tag_name === 'string' ? release.tag_name : null,
    version: version.raw,
    name: typeof release.name === 'string' ? release.name : null,
    htmlUrl: typeof release.html_url === 'string' ? release.html_url : null,
    publishedAt: typeof release.published_at === 'string' ? release.published_at : null,
    prerelease: release.prerelease === true,
    releaseNotes: truncated ? rawNotes.slice(0, RELEASE_NOTES_LIMIT) : rawNotes,
    releaseNotesTruncated: truncated,
    asset: {
      name: asset.name,
      browserDownloadUrl: asset.browser_download_url,
      size: Number.isFinite(asset.size) ? asset.size : null,
      digest: typeof asset.digest === 'string' ? asset.digest : null,
      sha256: digestSha256(asset.digest),
      checksumName: checksum && typeof checksum.name === 'string' ? checksum.name : null,
      checksumUrl:
        checksum && typeof checksum.browser_download_url === 'string'
          ? checksum.browser_download_url
          : null,
    },
  }
}

/**
 * Pick the highest-version published release that actually has a macOS x64 DMG.
 * Linux-only releases are deliberately skipped so they cannot hide a Mac update.
 */
export function selectLatestRelease(releases) {
  if (!Array.isArray(releases)) return null
  const candidates = releases.map(releaseCandidate).filter(Boolean)
  candidates.sort((a, b) => {
    const byVersion = compareVersions(b.version, a.version)
    if (byVersion !== 0) return byVersion
    const byDate = Date.parse(b.release.published_at || 0) - Date.parse(a.release.published_at || 0)
    return Number.isFinite(byDate) ? byDate : 0
  })
  return candidates.length > 0 ? formattedRelease(candidates[0]) : null
}

/**
 * The running DSH CLI package version is the desktop app version in this build.
 * DSH_INSTALL_DIR is preferred. If the Host was launched without it, derive the
 * install path from the process arguments (for example the dsh-desktop-host
 * entry path or the explicit install-directory argument). app.asar paths work
 * because the Host process is Electron's Node runtime.
 */
export function readInstalledVersion(env = process.env, argv = process.argv) {
  const candidates = []
  const addCandidate = (directory) => {
    if (typeof directory === 'string' && directory.trim()) candidates.push(directory.trim())
  }

  addCandidate(env?.DSH_INSTALL_DIR)
  for (const arg of Array.isArray(argv) ? argv : []) {
    if (typeof arg !== 'string' || arg.length === 0) continue
    const normalized = arg.replace(/\\/g, '/')
    const hostMatch = /^(.*)\/node_modules\/@deepseek-ai\/dsh-desktop-host(?:\/|$)/.exec(normalized)
    if (hostMatch) addCandidate(`${hostMatch[1]}/node_modules/@deepseek-ai/dsh`)
    const dshMatch = /^(.*\/node_modules\/@deepseek-ai\/dsh)(?:\/|$)/.exec(normalized)
    if (dshMatch) addCandidate(dshMatch[1])
    if (!arg.startsWith('-')) {
      addCandidate(arg)
      addCandidate(`${arg.replace(/[\\/]+$/, '')}/node_modules/@deepseek-ai/dsh`)
    }
  }

  const seen = new Set()
  let firstError = null
  for (const directory of candidates) {
    if (seen.has(directory)) continue
    seen.add(directory)
    try {
      const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
      if (
        manifest &&
        manifest.name === '@deepseek-ai/dsh' &&
        typeof manifest.version === 'string' &&
        manifest.version.length > 0
      ) {
        return { version: manifest.version, error: null }
      }
    } catch (error) {
      if (firstError === null) firstError = error
    }
  }

  return {
    version: null,
    error:
      candidates.length === 0
        ? 'Unable to locate the DSH installation.'
        : `Unable to read the current DSH version: ${firstError?.message || String(firstError)}`,
  }
}

async function performRequest(fetchImpl, url, options, timeoutMs) {
  if (typeof fetchImpl !== 'function') {
    throw codedError('network', 'No fetch implementation is available in the Host process.')
  }

  const { accept, headers, ...fetchOptions } = options || {}
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  let handedOff = false
  try {
    let response
    try {
      response = await fetchImpl(url, {
        ...fetchOptions,
        headers: {
          Accept: accept ?? '*/*',
          'User-Agent': USER_AGENT,
          ...(headers || {}),
        },
        signal: controller.signal,
      })
    } catch (error) {
      if (controller.signal.aborted) {
        throw codedError('timeout', 'The GitHub request timed out.')
      }
      throw codedError('network', error?.message || 'The network request failed.')
    }

    if (!response || !response.ok) {
      let detail = ''
      try {
        const raw = await response.text()
        if (raw) {
          try {
            const payload = JSON.parse(raw)
            detail = typeof payload.message === 'string' ? payload.message : ''
          } catch {
            detail = raw
          }
        }
      } catch {
        // Keep the HTTP status as the useful part of the failure.
      }
      detail = detail.replace(/\s+/g, ' ').trim().slice(0, 220)
      const failure = codedError(
        'http',
        `GitHub returned HTTP ${response?.status ?? 'error'}${detail ? `: ${detail}` : ''}`,
      )
      failure.status = response?.status ?? null
      throw failure
    }
    // Keep the request timeout alive while the caller reads the body. Every
    // caller must invoke finish() in a finally block so a stalled body cannot
    // wedge the service's in-flight check.
    handedOff = true
    return {
      headers: response.headers,
      text: () => response.text(),
      json: () => response.json(),
      finish: () => clearTimeout(timeout),
    }
  } finally {
    if (!handedOff) clearTimeout(timeout)
  }
}

async function requestReleases(fetchImpl, url, timeoutMs) {
  const response = await performRequest(
    fetchImpl,
    url,
    {
      accept: 'application/vnd.github+json',
      headers: { 'X-GitHub-Api-Version': '2022-11-28' },
    },
    timeoutMs,
  )
  try {
    let releases
    try {
      releases = await response.json()
    } catch (error) {
      if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
        throw codedError('timeout', 'The GitHub request timed out.')
      }
      throw codedError('response', 'GitHub API returned invalid JSON.')
    }
    if (!Array.isArray(releases)) {
      throw codedError('response', 'GitHub API returned an unexpected release list.')
    }
    return releases
  } finally {
    response.finish()
  }
}

function xmlTag(block, name) {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block)
  return match ? match[1] : ''
}

function decodeXmlEntities(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const codePoint = Number.parseInt(hex, 16)
      return Number.isFinite(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ''
    })
    .replace(/&#([0-9]+);/g, (_, decimal) => {
      const codePoint = Number.parseInt(decimal, 10)
      return Number.isFinite(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ''
    })
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, entity) => {
      switch (entity) {
        case 'amp':
          return '&'
        case 'lt':
          return '<'
        case 'gt':
          return '>'
        case 'quot':
          return '"'
        case 'apos':
          return "'"
        default:
          return ''
      }
    })
}

function stripHtml(value) {
  return String(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Parse the public GitHub Releases Atom feed without a third-party XML package. */
export function parseReleaseFeed(xml) {
  if (typeof xml !== 'string') return []
  const entries = []
  const entryPattern = /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g
  let match
  while ((match = entryPattern.exec(xml)) !== null) {
    const block = match[1]
    const id = decodeXmlEntities(xmlTag(block, 'id')).trim()
    const title = decodeXmlEntities(xmlTag(block, 'title')).trim()
    const updated = decodeXmlEntities(xmlTag(block, 'updated')).trim()
    const linkMatch =
      /<link\b[^>]*\brel="alternate"[^>]*\bhref="([^"]+)"/.exec(block) ||
      /<link\b[^>]*\bhref="([^"]+)"[^>]*\brel="alternate"/.exec(block)
    const htmlUrl = linkMatch ? decodeXmlEntities(linkMatch[1]) : null
    const notes = decodeXmlEntities(
      stripHtml(decodeXmlEntities(xmlTag(block, 'content'))),
    ).trim()

    let tag = id ? id.split('/').filter(Boolean).pop() : ''
    if (!tag && htmlUrl) {
      try {
        tag = decodeURIComponent(htmlUrl.split('/').filter(Boolean).pop() || '')
      } catch {
        tag = htmlUrl.split('/').filter(Boolean).pop() || ''
      }
    }
    if (!tag) continue
    entries.push({
      tag,
      title: title || null,
      updated: updated || null,
      htmlUrl,
      notes,
    })
  }
  return entries
}

export function parseChecksum(value) {
  const match = /\b([a-f0-9]{64})\b/i.exec(String(value ?? ''))
  return match ? match[1].toLowerCase() : null
}

async function requestFeed(fetchImpl, feedUrl, timeoutMs) {
  const response = await performRequest(
    fetchImpl,
    feedUrl,
    { accept: 'application/atom+xml, application/xml;q=0.9, text/xml;q=0.8' },
    timeoutMs,
  )
  try {
    try {
      return parseReleaseFeed(await response.text())
    } catch (error) {
      if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
        throw codedError('timeout', 'The GitHub request timed out.')
      }
      throw codedError('response', 'GitHub Releases feed could not be read.')
    }
  } finally {
    response.finish()
  }
}

function feedCandidateRelease(entry, version, assetName, assetUrl, checksumUrl, sha256, size) {
  const rawNotes = typeof entry.notes === 'string' ? entry.notes : ''
  const truncated = rawNotes.length > RELEASE_NOTES_LIMIT
  return {
    tag: entry.tag,
    version: version.raw,
    name: entry.title || null,
    htmlUrl: entry.htmlUrl || null,
    publishedAt: entry.updated || null,
    prerelease: false,
    releaseNotes: truncated ? rawNotes.slice(0, RELEASE_NOTES_LIMIT) : rawNotes,
    releaseNotesTruncated: truncated,
    asset: {
      name: assetName,
      browserDownloadUrl: assetUrl,
      size,
      digest: sha256 ? `sha256:${sha256}` : null,
      sha256,
      checksumName: `${assetName}.sha256`,
      checksumUrl,
    },
  }
}

async function pickFeedRelease(fetchImpl, entries, assetBase, timeoutMs, maxCandidates = MAX_FEED_CANDIDATES) {
  const candidates = []
  for (const entry of entries) {
    const version = normalizeVersion(entry.tag)
    if (version) candidates.push({ entry, version })
  }
  candidates.sort((a, b) => compareVersions(b.version, a.version))

  for (const { entry, version } of candidates.slice(0, maxCandidates)) {
    const assetName = `deepseek-harness-${version.raw}-mac-x64-unsigned.dmg`
    const assetUrl = `${assetBase}/${encodeURIComponent(entry.tag)}/${encodeURIComponent(assetName)}`
    const checksumUrl = `${assetUrl}.sha256`

    let checksumResponse = null
    try {
      checksumResponse = await performRequest(
        fetchImpl,
        checksumUrl,
        { accept: 'text/plain' },
        timeoutMs,
      )
    } catch (error) {
      if (!(error?.code === 'http' && (error.status === 404 || error.status === 410))) {
        throw error
      }
    }

    let sha256 = null
    if (checksumResponse) {
      try {
        sha256 = parseChecksum(await checksumResponse.text())
      } catch {
        sha256 = null
      } finally {
        checksumResponse.finish()
      }
    }

    let size = null
    let headConfirmed = false
    try {
      const headResponse = await performRequest(
        fetchImpl,
        assetUrl,
        { method: 'HEAD', accept: '*/*' },
        timeoutMs,
      )
      try {
        const length = headResponse.headers?.get?.('content-length')
        const parsedLength = length == null ? NaN : Number(length)
        if (Number.isFinite(parsedLength) && parsedLength > 0) size = parsedLength
        headConfirmed = true
      } finally {
        headResponse.finish()
      }
    } catch (error) {
      if (error?.code === 'http' && (error.status === 404 || error.status === 410)) continue
      if (error?.code === 'network' || error?.code === 'timeout') throw error
      if (!sha256) throw error
      // A HEAD-only HTTP failure still leaves a checksum-verified update.
    }

    if (!headConfirmed && !sha256) {
      continue
    }

    return feedCandidateRelease(
      entry,
      version,
      assetName,
      assetUrl,
      checksumUrl,
      sha256,
      size,
    )
  }
  return null
}

/**
 * Host update checker. fetchImpl, env, clock and platform are injectable so the
 * network error paths and release selection can be tested without DSH itself.
 */
export function createUpdateService(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis)
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const now = options.now ?? (() => Date.now())
  const ttlMs = options.ttlMs ?? CHECK_TTL_MS
  const errorTtlMs = options.errorTtlMs ?? ERROR_TTL_MS
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS
  const overallTimeoutMs = options.overallTimeoutMs ?? OVERALL_CHECK_TIMEOUT_MS
  const maxFeedCandidates = options.maxFeedCandidates ?? MAX_FEED_CANDIDATES
  const repoOwner = options.repoOwner ?? REPO_OWNER
  const repoName = options.repoName ?? REPO_NAME
  const releasesUrl =
    options.releasesUrl ??
    `https://api.github.com/repos/${repoOwner}/${repoName}/releases?per_page=30`
  const feedUrl =
    options.feedUrl === undefined
      ? `https://github.com/${repoOwner}/${repoName}/releases.atom`
      : options.feedUrl
  const assetBase =
    options.assetBase ??
    `https://github.com/${repoOwner}/${repoName}/releases/download`

  const supported = platform === 'darwin' && arch === 'x64'
  const versionInfo = supported ? readInstalledVersion(env) : { version: null, error: null }
  const currentNormalized = versionInfo.version ? normalizeVersion(versionInfo.version) : null

  let latest = null
  let error = null
  let checkedAt = null
  let successAt = null
  let lastAttemptAt = null
  let inFlight = null

  function snapshot() {
    let updateAvailable = false
    if (supported && latest && currentNormalized) {
      try {
        updateAvailable = compareVersions(latest.version, currentNormalized) > 0
      } catch {
        updateAvailable = false
      }
    }
    let currentVersionError = versionInfo.error
    if (supported && versionInfo.version && !currentNormalized) {
      currentVersionError = `Unable to parse the current version (${versionInfo.version}).`
    }
    if (supported && !versionInfo.version && !currentVersionError) {
      currentVersionError = 'Unable to read the current DSH version.'
    }
    return {
      supported,
      platform,
      arch,
      repo: `${repoOwner}/${repoName}`,
      currentVersion: versionInfo.version,
      currentVersionError: currentVersionError || null,
      checkedAt: checkedAt === null ? null : new Date(checkedAt).toISOString(),
      successAt: successAt === null ? null : new Date(successAt).toISOString(),
      error,
      latest,
      updateAvailable,
    }
  }

  async function loadLatest() {
    let feedError = null
    let feedParsed = false
    if (feedUrl) {
      try {
        const entries = await requestFeed(fetchImpl, feedUrl, timeoutMs)
        feedParsed = true
        try {
          const fromFeed = await pickFeedRelease(
            fetchImpl,
            entries,
            assetBase,
            timeoutMs,
            maxFeedCandidates,
          )
          if (fromFeed) return fromFeed
        } catch (caught) {
          feedError = caught
        }
      } catch (caught) {
        feedError = caught
        feedParsed = false
      }
    }
    try {
      const releases = await requestReleases(fetchImpl, releasesUrl, timeoutMs)
      return selectLatestRelease(releases)
    } catch (apiError) {
      if (feedParsed && !feedError) return null
      throw feedError || apiError
    }
  }

  async function check() {
    if (!supported) return snapshot()
    if (inFlight) return inFlight
    lastAttemptAt = now()
    inFlight = (async () => {
      let updateDeadline = null
      try {
        const deadline = new Promise((_, reject) => {
          updateDeadline = setTimeout(
            () => reject(codedError('timeout', 'The update check timed out.')),
            overallTimeoutMs,
          )
        })
        latest = await Promise.race([loadLatest(), deadline])
        successAt = now()
        error = null
      } catch (caught) {
        // Keep the last good release data, if any, and surface the fresh error.
        error = toErrorInfo(caught)
      } finally {
        if (updateDeadline !== null) clearTimeout(updateDeadline)
        checkedAt = now()
        inFlight = null
      }
      return snapshot()
    })()
    return inFlight
  }

  async function status() {
    if (!supported) return snapshot()
    if (checkedAt !== null) {
      const age = now() - lastAttemptAt
      const effectiveTtl = error ? Math.min(ttlMs, errorTtlMs) : ttlMs
      if (age < effectiveTtl) return snapshot()
    }
    return check()
  }

  return { snapshot, status, check }
}

function sendJson(res, statusCode, body, extraHeaders = {}) {
  if (!res || typeof res.end !== 'function') return
  try {
    if (res.headersSent) return
    res.writeHead(statusCode, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    })
    res.end(JSON.stringify(body))
  } catch {
    // The HTTP connection may already be closed; there is nothing useful to send.
  }
}

/**
 * The /api routes are registered on DSH's authenticated web server. They only
 * trigger the public GitHub check and never accept a URL or credentials.
 */
export function createRouteHandlers(service, installer = null) {
  async function status(req, res) {
    if (req.method !== 'GET') {
      return sendJson(res, 405, { ok: false, error: 'method-not-allowed' }, { Allow: 'GET' })
    }
    try {
      const snapshot = await service.status()
      sendJson(res, 200, { ok: true, ...snapshot })
    } catch (caught) {
      sendJson(res, 500, {
        ok: false,
        error: { code: 'internal', message: caught?.message || String(caught) },
      })
    }
  }

  async function check(req, res) {
    if (req.method !== 'POST') {
      return sendJson(res, 405, { ok: false, error: 'method-not-allowed' }, { Allow: 'POST' })
    }
    try {
      const snapshot = await service.check()
      sendJson(res, 200, { ok: true, ...snapshot })
    } catch (caught) {
      sendJson(res, 500, {
        ok: false,
        error: { code: 'internal', message: caught?.message || String(caught) },
      })
    }
  }

  async function install(req, res) {
    if (!installer) {
      return sendJson(res, 404, { ok: false, error: 'install-unavailable' })
    }
    if (req.method === 'POST') {
      // A custom request header cannot be sent by a cross-site HTML form, and
      // it forces an authenticated cookie request through a CORS preflight.
      if (req.headers?.['x-dsh-update-intent'] !== '1') {
        return sendJson(res, 403, { ok: false, error: 'install-intent-required' })
      }
      try {
        const installState = await installer.start()
        sendJson(res, 200, { ok: true, install: installState })
      } catch (caught) {
        sendJson(res, 500, {
          ok: false,
          error: { code: 'internal', message: caught?.message || String(caught) },
        })
      }
      return
    }
    if (req.method === 'GET') {
      try {
        const installState = await installer.getState()
        sendJson(res, 200, { ok: true, install: installState })
      } catch (caught) {
        sendJson(res, 500, {
          ok: false,
          error: { code: 'internal', message: caught?.message || String(caught) },
        })
      }
      return
    }
    return sendJson(res, 405, { ok: false, error: 'method-not-allowed' }, { Allow: 'GET, POST' })
  }

  return { status, check, install }
}

export function apply(ctx) {
  const service = createUpdateService()
  const installer = createInstallerService({
    getUpdateState: () => service.snapshot(),
    logger: ctx.logger,
  })
  const handlers = createRouteHandlers(service, installer)
  const disposers = []

  for (const [path, handler] of [
    [STATUS_PATH, handlers.status],
    [CHECK_PATH, handlers.check],
    [INSTALL_PATH, handlers.install],
  ]) {
    try {
      const dispose = ctx.webServer.register({ kind: 'exact', path, handler })
      if (typeof dispose === 'function') disposers.push(dispose)
    } catch (caught) {
      ctx.logger?.warn?.(
        `[dsh-desktop-x-update] route ${path} was not registered: ${caught?.message || String(caught)}`,
      )
    }
  }

  ctx.effect(() => () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose()
      } catch {
        // The route may already have been released during profile teardown.
      }
    }
    installer.dispose()
  })

  ctx.logger?.info?.(
    `[dsh-desktop-x-update] ready (${service.snapshot().platform}/${service.snapshot().arch}, current ${service.snapshot().currentVersion || 'unknown'})`,
  )
}
