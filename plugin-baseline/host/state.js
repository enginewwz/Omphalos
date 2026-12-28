import { cleanPath, isRecord, clamp } from './util.js'

export const STATE_VERSION = 1

export const AREA_METRICS = ['loc', 'bytes', 'score']
export const HEIGHT_METRICS = ['loc', 'bytes', 'score', 'functions']
export const COLOR_METRICS = ['fileType', 'loc', 'bytes', 'score', 'module']
export const SORT_METRICS = ['loc', 'bytes', 'score', 'name']
export const GRANULARITIES = ['file', 'function']
export const GROUPING_MODES = ['directory', 'groups']
export const EMPHASIS_LEVELS = ['focus', 'related', 'context']

const PATCH_KEYS = new Set([
  'mapping', 'sort', 'sortDir', 'grouping', 'granularity', 'emphasis', 'style',
  'scores', 'notes', 'filters', 'hide', 'show', 'collapse', 'expand', 'focus',
])

const MAX_NOTE_LENGTH = 4000

const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([^)]{1,80}\)|[a-zA-Z]{2,24}|transparent)$/i

export function defaultLayer() {
  return {
    mapping: { area: 'loc', height: 'functions', color: 'fileType' },
    sort: 'loc',
    sortDir: 'desc',
    grouping: { mode: 'directory', groups: [] },
    granularity: 'file',
    collapsed: [],
    expanded: [],
    hidden: [],
    emphasis: {},
    style: {},
    scores: {},
    notes: {},
    filters: { hideDocuments: false },
    focus: null,
  }
}

export function defaultState(sessionId, cwd) {
  const now = Date.now()
  return {
    version: STATE_VERSION,
    sessionId,
    cwd,
    repo: cwd,
    attached: true,
    activeLayer: 'auto',
    revision: 0,
    createdAt: now,
    updatedAt: now,
    layers: {
      auto: defaultLayer(),
      manual: defaultLayer(),
    },
  }
}

function colorValue(value, label) {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !COLOR_PATTERN.test(value.trim())) {
    throw new Error(`${label} must be a CSS color`)
  }
  return value.trim()
}

function selectorValue(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty selector`)
  const raw = value.trim()
  if (raw.startsWith('group:')) {
    const id = raw.slice(6)
    if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error(`${label} has an invalid group id`)
    return raw
  }
  const hash = raw.indexOf('#')
  const pathPart = hash === -1 ? raw : raw.slice(0, hash)
  const symbolPart = hash === -1 ? '' : raw.slice(hash + 1)
  const path = cleanPath(pathPart)
  if (path === '') throw new Error(`${label} must be a repository-relative path`)
  if (hash !== -1 && symbolPart.trim() === '') throw new Error(`${label} has an empty symbol`)
  return hash === -1 ? path : `${path}#${symbolPart}`
}

function stringList(value, label) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`)
  return [...new Set(value.map((entry, index) => selectorValue(entry, `${label}[${index}]`)))]
}

function normalizeGrouping(raw, label = 'grouping') {
  if (raw === undefined) return { mode: 'directory', groups: [] }
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const mode = raw.mode ?? 'directory'
  if (!GROUPING_MODES.includes(mode)) throw new Error(`${label}.mode must be directory or groups`)
  if (mode === 'directory') return { mode, groups: [] }
  if (!Array.isArray(raw.groups)) throw new Error(`${label}.groups must be an array`)
  if (raw.groups.length > 100) throw new Error(`${label}.groups supports at most 100 groups`)
  const used = new Set()
  const groups = []
  for (const [index, value] of raw.groups.entries()) {
    if (!isRecord(value)) throw new Error(`${label}.groups[${index}] must be an object`)
    const labelText = typeof value.label === 'string' && value.label.trim() !== ''
      ? value.label.trim().slice(0, 80)
      : `Module ${index + 1}`
    let id = typeof value.id === 'string' && value.id.trim() !== ''
      ? value.id.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
      : ''
    if (id === '') id = `m${index + 1}`
    while (used.has(id)) id = `${id}-${index + 1}`
    used.add(id)
    const paths = Array.isArray(value.paths)
      ? [...new Set(value.paths.map((path, pathIndex) => cleanPath(path)).filter(Boolean))]
      : []
    if (typeof value.paths !== 'undefined' && !Array.isArray(value.paths)) {
      throw new Error(`${label}.groups[${index}].paths must be an array`)
    }
    if (paths.length === 0) throw new Error(`${label}.groups[${index}].paths must contain a path`)
    groups.push({ id, label: labelText, paths })
  }
  return { mode, groups }
}

function normalizeEmphasis(raw, label) {
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const result = {}
  for (const [selector, level] of Object.entries(raw)) {
    if (level === null) continue
    if (!EMPHASIS_LEVELS.includes(level)) throw new Error(`${label}[${selector}] must be focus, related, or context`)
    result[selectorValue(selector, label)] = level
  }
  return result
}

function normalizeStyle(raw, label) {
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const result = {}
  for (const [selector, style] of Object.entries(raw)) {
    if (!isRecord(style)) throw new Error(`${label}[${selector}] must be an object`)
    const normalized = {}
    if (style.color !== undefined && style.color !== null) {
      normalized.color = colorValue(style.color, `${label}[${selector}].color`)
    }
    if (style.height !== undefined && style.height !== null) {
      const height = Number(style.height)
      if (!Number.isFinite(height) || height < 0.25 || height > 4) {
        throw new Error(`${label}[${selector}].height must be between 0.25 and 4`)
      }
      normalized.height = height
    }
    if (Object.keys(normalized).length > 0) result[selectorValue(selector, label)] = normalized
  }
  return result
}

function normalizeScores(raw, label) {
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const result = {}
  for (const [selector, value] of Object.entries(raw)) {
    if (value === null) continue
    const score = Number(value)
    if (!Number.isFinite(score)) throw new Error(`${label}[${selector}] must be a number`)
    result[selectorValue(selector, label)] = clamp(score, 0, 1)
  }
  return result
}

export function normalizeNoteText(value, label) {
  if (typeof value !== 'string') throw new Error(`${label} must be a string`)
  const text = value.trim()
  if (text.length > MAX_NOTE_LENGTH) throw new Error(`${label} must be at most ${MAX_NOTE_LENGTH} characters`)
  return text
}

function normalizeFilters(raw, label = 'filters') {
  if (raw === undefined) return { hideDocuments: false }
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  if (raw.hideDocuments !== undefined && typeof raw.hideDocuments !== 'boolean') {
    throw new Error(`${label}.hideDocuments must be a boolean`)
  }
  return { hideDocuments: raw.hideDocuments === true }
}

function normalizeNotes(raw, label) {
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const result = {}
  for (const [selector, value] of Object.entries(raw)) {
    if (value === null) continue
    const text = normalizeNoteText(value, `${label}[${selector}]`)
    if (text === '') continue
    result[selectorValue(selector, label)] = text
  }
  return result
}

export function normalizeLayer(raw = {}, label = 'layer') {
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const base = defaultLayer()
  const source = raw.mapping
  if (source !== undefined && !isRecord(source)) throw new Error(`${label}.mapping must be an object`)
  const mapping = { ...base.mapping }
  if (source) {
    if (source.area !== undefined) {
      if (!AREA_METRICS.includes(source.area)) throw new Error(`${label}.mapping.area must be one of ${AREA_METRICS.join(', ')}`)
      mapping.area = source.area
    }
    if (source.height !== undefined) {
      if (!HEIGHT_METRICS.includes(source.height)) throw new Error(`${label}.mapping.height must be one of ${HEIGHT_METRICS.join(', ')}`)
      mapping.height = source.height
    }
    if (source.color !== undefined) {
      if (!COLOR_METRICS.includes(source.color)) throw new Error(`${label}.mapping.color must be one of ${COLOR_METRICS.join(', ')}`)
      mapping.color = source.color
    }
  }
  const sort = raw.sort ?? base.sort
  if (!SORT_METRICS.includes(sort)) throw new Error(`${label}.sort must be one of ${SORT_METRICS.join(', ')}`)
  const sortDir = raw.sortDir ?? base.sortDir
  if (!['asc', 'desc'].includes(sortDir)) throw new Error(`${label}.sortDir must be asc or desc`)
  const granularity = raw.granularity ?? base.granularity
  if (!GRANULARITIES.includes(granularity)) throw new Error(`${label}.granularity must be file or function`)
  const focus = raw.focus ?? null
  if (focus !== null) selectorValue(focus, `${label}.focus`)
  return {
    mapping,
    sort,
    sortDir,
    grouping: normalizeGrouping(raw.grouping, `${label}.grouping`),
    granularity,
    collapsed: stringList(raw.collapsed, `${label}.collapsed`),
    expanded: stringList(raw.expanded, `${label}.expanded`),
    hidden: stringList(raw.hidden, `${label}.hidden`),
    emphasis: normalizeEmphasis(raw.emphasis, `${label}.emphasis`),
    style: normalizeStyle(raw.style, `${label}.style`),
    scores: normalizeScores(raw.scores, `${label}.scores`),
    notes: normalizeNotes(raw.notes, `${label}.notes`),
    filters: normalizeFilters(raw.filters, `${label}.filters`),
    focus,
  }
}

export function normalizeState(raw, fallback = {}) {
  if (!isRecord(raw)) throw new Error('map state must be an object')
  const version = Number(raw.version)
  if (version !== STATE_VERSION) throw new Error(`unsupported map state version: ${String(raw.version)}`)
  const sessionId = typeof raw.sessionId === 'string' ? raw.sessionId : fallback.sessionId
  if (!sessionId) throw new Error('map state is missing sessionId')
  const cwd = typeof raw.cwd === 'string' ? raw.cwd : fallback.cwd
  if (!cwd) throw new Error('map state is missing cwd')
  const activeLayer = raw.activeLayer === 'manual' ? 'manual' : 'auto'
  const layers = isRecord(raw.layers) ? raw.layers : {}
  const state = {
    version: STATE_VERSION,
    sessionId,
    cwd,
    repo: typeof raw.repo === 'string' ? raw.repo : cwd,
    attached: raw.attached !== false,
    activeLayer,
    revision: Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    layers: {
      auto: normalizeLayer(layers.auto, 'layers.auto'),
      manual: normalizeLayer(layers.manual, 'layers.manual'),
    },
  }
  return state
}

export function cloneLayer(layer) {
  return structuredClone(layer)
}

function targetLayerFor(state, layer) {
  const target = layer === undefined ? state.activeLayer : layer
  if (target !== 'auto' && target !== 'manual') throw new Error('layer must be auto or manual')
  return target
}

export function applyPatch(state, layerName, patch) {
  const target = targetLayerFor(state, layerName)
  if (!isRecord(patch)) throw new Error('patch must be an object')
  for (const key of Object.keys(patch)) {
    if (!PATCH_KEYS.has(key)) throw new Error(`unsupported patch field: ${key}`)
  }
  const current = state.layers[target]
  let next = cloneLayer(current)
  const warnings = []

  if (patch.mapping !== undefined) {
    if (!isRecord(patch.mapping)) throw new Error('patch.mapping must be an object')
    const mapping = { ...next.mapping }
    for (const key of ['area', 'height', 'color']) {
      if (patch.mapping[key] !== undefined) mapping[key] = patch.mapping[key]
    }
    Object.assign(next, { mapping })
  }
  if (patch.sort !== undefined) next.sort = patch.sort
  if (patch.sortDir !== undefined) next.sortDir = patch.sortDir
  if (patch.grouping !== undefined) next.grouping = patch.grouping
  if (patch.granularity !== undefined) next.granularity = patch.granularity

  if (patch.emphasis !== undefined) {
    if (!Array.isArray(patch.emphasis)) throw new Error('patch.emphasis must be an array')
    next.emphasis = { ...next.emphasis }
    for (const entry of patch.emphasis) {
      if (!isRecord(entry)) throw new Error('patch.emphasis entries must be objects')
      const selector = selectorValue(entry.path, 'patch.emphasis.path')
      if (entry.level === null) delete next.emphasis[selector]
      else {
        if (!EMPHASIS_LEVELS.includes(entry.level)) throw new Error('patch.emphasis.level must be focus, related, or context')
        next.emphasis[selector] = entry.level
      }
    }
  }
  if (patch.style !== undefined) {
    if (!Array.isArray(patch.style)) throw new Error('patch.style must be an array')
    next.style = { ...next.style }
    for (const entry of patch.style) {
      if (!isRecord(entry)) throw new Error('patch.style entries must be objects')
      const selector = selectorValue(entry.path, 'patch.style.path')
      const style = { ...(next.style[selector] ?? {}) }
      if (entry.color !== undefined) {
        if (entry.color === null) delete style.color
        else style.color = colorValue(entry.color, 'patch.style.color')
      }
      if (entry.height !== undefined) {
        if (entry.height === null) delete style.height
        else {
          const height = Number(entry.height)
          if (!Number.isFinite(height) || height < 0.25 || height > 4) {
            throw new Error('patch.style.height must be between 0.25 and 4')
          }
          style.height = height
        }
      }
      if (Object.keys(style).length === 0) delete next.style[selector]
      else next.style[selector] = style
    }
  }
  if (patch.scores !== undefined) {
    if (!Array.isArray(patch.scores)) throw new Error('patch.scores must be an array')
    next.scores = { ...next.scores }
    for (const entry of patch.scores) {
      if (!isRecord(entry)) throw new Error('patch.scores entries must be objects')
      const selector = selectorValue(entry.path, 'patch.scores.path')
      if (entry.score === null) delete next.scores[selector]
      else {
        const score = Number(entry.score)
        if (!Number.isFinite(score) || score < 0 || score > 1) throw new Error('patch.scores.score must be between 0 and 1')
        next.scores[selector] = score
      }
    }
  }
  if (patch.filters !== undefined) {
    if (!isRecord(patch.filters)) throw new Error('patch.filters must be an object')
    next.filters = normalizeFilters({ ...(next.filters ?? {}), ...patch.filters }, 'patch.filters')
  }
  if (patch.notes !== undefined) {
    if (!Array.isArray(patch.notes)) throw new Error('patch.notes must be an array')
    next.notes = { ...next.notes }
    for (const entry of patch.notes) {
      if (!isRecord(entry)) throw new Error('patch.notes entries must be objects')
      const selector = selectorValue(entry.path, 'patch.notes.path')
      if (entry.text === null) delete next.notes[selector]
      else {
        const text = normalizeNoteText(entry.text, 'patch.notes.text')
        if (text === '') delete next.notes[selector]
        else next.notes[selector] = text
      }
    }
  }
  if (patch.hide !== undefined) {
    next.hidden = [...new Set([...next.hidden, ...stringList(patch.hide, 'patch.hide')])]
  }
  if (patch.show !== undefined) {
    const shown = new Set(stringList(patch.show, 'patch.show'))
    next.hidden = next.hidden.filter(selector => !shown.has(selector))
  }
  if (patch.collapse !== undefined) {
    const collapse = stringList(patch.collapse, 'patch.collapse')
    next.collapsed = [...new Set([...next.collapsed, ...collapse])]
    const collapsed = new Set(next.collapsed)
    next.expanded = next.expanded.filter(selector => !collapsed.has(selector))
  }
  if (patch.expand !== undefined) {
    const expand = stringList(patch.expand, 'patch.expand')
    next.expanded = [...new Set([...next.expanded, ...expand])]
    const expanded = new Set(next.expanded)
    next.collapsed = next.collapsed.filter(selector => !expanded.has(selector))
  }
  if (patch.focus !== undefined) {
    if (patch.focus === null) next.focus = null
    else next.focus = selectorValue(patch.focus, 'patch.focus')
  }
  next = normalizeLayer(next, `layers.${target}`)
  state.layers[target] = next
  if (warnings.length > 0) state.warnings = warnings
  state.revision += 1
  state.updatedAt = Date.now()
  return { state, target, layer: next }
}

export function syncLayers(state, from, to) {
  if (!['auto', 'manual'].includes(from) || !['auto', 'manual'].includes(to)) {
    throw new Error('sync requires auto and manual layers')
  }
  if (from === to) throw new Error('sync source and target must differ')
  state.layers[to] = cloneLayer(state.layers[from])
  state.revision += 1
  state.updatedAt = Date.now()
  return state
}

export function resetLayerState(state, layerName) {
  const target = targetLayerFor(state, layerName)
  state.layers[target] = defaultLayer()
  state.revision += 1
  state.updatedAt = Date.now()
  return state
}

export function touchRevision(state) {
  state.revision += 1
  state.updatedAt = Date.now()
  return state
}
