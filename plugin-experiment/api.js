import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const API_PREFIX = '/vibe-map-experiment/api'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export const MAP_MODE_ENTRIES = {
  main: {
    id: 'vibe-map-main',
    module: resolve(ROOT, 'plugin/index.js'),
  },
  baseline: {
    id: 'vibe-map-baseline',
    module: resolve(ROOT, 'plugin-baseline/index.js'),
  },
}

const MODES = ['main', 'baseline']

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 64 * 1024) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('request body must be a JSON object')
  }
  return parsed
}

function send(response, status, body) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(body))
}

function oneMatch(entries, label) {
  if (entries.length > 1) {
    throw new Error(`more than one Vibe Map ${label} entry is configured`)
  }
  return entries[0] ?? null
}

function moduleName(value) {
  if (typeof value !== 'string') return ''
  if (!value.startsWith('file://')) return value
  try {
    return fileURLToPath(value)
  } catch {
    return value
  }
}

function findEntry(loader, descriptor) {
  const entries = [...loader.entries()]
  const byModule = entries.filter(entry => moduleName(entry.options?.name) === descriptor.module)
  if (byModule.length > 0) return oneMatch(byModule, descriptor.id)
  const byId = entries.filter(entry => entry.options?.id === descriptor.id)
  return oneMatch(byId, descriptor.id)
}

function describeEntry(entry) {
  if (entry === null) {
    return { available: false, enabled: false }
  }
  return {
    available: true,
    enabled: !entry.disabled,
    id: entry.options?.id,
    module: entry.options?.name,
    config: entry.options?.config,
  }
}

function modeOf(entries) {
  const main = entries.main !== null && !entries.main.disabled
  const baseline = entries.baseline !== null && !entries.baseline.disabled
  if (main && baseline) return 'both'
  if (main) return 'main'
  if (baseline) return 'baseline'
  return 'none'
}

/** Read the live enablement of the two Vibe Map plugin entries. */
export function readMapMode(loader) {
  const entries = {
    main: findEntry(loader, MAP_MODE_ENTRIES.main),
    baseline: findEntry(loader, MAP_MODE_ENTRIES.baseline),
  }
  return {
    mode: modeOf(entries),
    main: describeEntry(entries.main),
    baseline: describeEntry(entries.baseline),
  }
}

async function setEntryEnabled(entry, enabled) {
  await entry.update({ disabled: !enabled })
  if (entry.disabled !== !enabled) {
    throw new Error(`could not ${enabled ? 'enable' : 'disable'} the Vibe Map ${entry.options?.id ?? 'entry'} entry`)
  }
}

/** Switch the two loader entries so exactly one implementation is active. */
export async function switchMapMode(loader, mode, logger = console) {
  if (!MODES.includes(mode)) throw new Error('mode must be main or baseline')
  const entries = {
    main: findEntry(loader, MAP_MODE_ENTRIES.main),
    baseline: findEntry(loader, MAP_MODE_ENTRIES.baseline),
  }
  const missing = []
  if (entries.main === null) missing.push('vibe-map-main')
  if (entries.baseline === null) missing.push('vibe-map-baseline')
  if (missing.length > 0) {
    throw new Error(`Vibe Map entries are not both configured in the loader: missing ${missing.join(', ')}`)
  }

  const target = entries[mode]
  const otherName = mode === 'main' ? 'baseline' : 'main'
  const other = entries[otherName]
  const otherWasEnabled = !other.disabled

  if (!target.disabled && !otherWasEnabled) {
    return readMapMode(loader)
  }

  if (otherWasEnabled) await setEntryEnabled(other, false)
  try {
    if (target.disabled) await setEntryEnabled(target, true)
  } catch (error) {
    if (otherWasEnabled) {
      try {
        await setEntryEnabled(other, true)
      } catch {
        // Preserve the original failure; the previous implementation may need a manual switch.
      }
    }
    throw error
  }

  const state = readMapMode(loader)
  logger.info?.('vibe-map-experiment: switched to %s', mode)
  return state
}

export function registerApi(webServer, loader, logger = console) {
  let switching = Promise.resolve()
  return webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://localhost')
        const path = url.pathname.slice(API_PREFIX.length) || '/'
        const method = request.method ?? 'GET'
        if (method === 'GET' && path === '/state') {
          return send(response, 200, readMapMode(loader))
        }
        if (method === 'POST' && path === '/switch') {
          const body = await readJson(request)
          const run = switching.then(
            () => switchMapMode(loader, body.mode, logger),
            () => switchMapMode(loader, body.mode, logger),
          )
          switching = run.catch(() => {})
          return send(response, 200, await run)
        }
        send(response, 404, { error: `unknown endpoint: ${method} ${path}` })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        logger.warn?.('vibe-map-experiment api: %s', message)
        send(response, 400, { error: message })
      }
    },
  })
}
