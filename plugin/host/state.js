import { cleanPath, isRecord, clamp } from './util.js'

export const STATE_VERSION = 2

export const AREA_METRICS = ['loc', 'bytes', 'score', 'moduleSize']
export const HEIGHT_METRICS = ['loc', 'bytes', 'score', 'functions', 'importance', 'hotness']
export const COLOR_METRICS = ['fileType', 'loc', 'bytes', 'score', 'module', 'hotness', 'importance']
export const SORT_METRICS = ['loc', 'bytes', 'score', 'name', 'importance', 'hotness', 'moduleSize']
export const GRANULARITIES = ['file', 'function']
export const GROUPING_MODES = ['directory', 'groups']
export const EMPHASIS_LEVELS = ['focus', 'related', 'context']
export const MARK_KINDS = ['planned', 'changed']
export const LAYER_VIEWS = ['latest', 'archive']
export const VIEW_LEVELS = ['module', 'file', 'function']

const PATCH_KEYS = new Set([
  'mapping', 'sort', 'sortDir', 'grouping', 'granularity', 'emphasis', 'style',
  'scores', 'importance', 'notes', 'filters', 'hide', 'show', 'collapse', 'expand',
  'focus', 'settings', 'marks', 'clustering', 'locked',
  'viewLevel',
])

const MAX_NOTE_LENGTH = 4000
const MAX_GROUPS = 500
const MAX_CLUSTERS = 8

const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([^)]{1,80}\)|[a-zA-Z]{2,24}|transparent)$/i

export function defaultSettings() {
  return {
    relevanceColoring: true,
    changeHighlighting: true,
    plannedColor: '#f59e0b',
    changedColor: '#22c55e',
  }
}

function defaultClustering() {
  return { enabled: false, active: null, parts: [] }
}

export function defaultLayer() {
  return {
    mapping: { area: 'moduleSize', height: 'importance', color: 'module' },
    sort: 'loc',
    sortDir: 'desc',
    grouping: { mode: 'directory', groups: [] },
    granularity: 'file',
    viewLevel: 'file',
    locked: false,
    collapsed: [],
    expanded: [],
    hidden: [],
    emphasis: {},
    style: {},
    scores: {},
    importance: {},
    notes: {},
    filters: { hideDocuments: false },
    focus: null,
    settings: defaultSettings(),
    marks: {},
    clustering: defaultClustering(),
    palette: { mode: 'default', previous: null },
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
    activeLayer: 'latest',
    revision: 0,
    createdAt: now,
    updatedAt: now,
    layers: {
      latest: defaultLayer(),
      archive: null,
    },
    archiveUpdatedAt: null,
    organization: {
      status: 'idle',
      error: null,
      source: null,
      updatedAt: null,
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

function sanitizeId(value, fallback, label) {
  let id = typeof value === 'string' && value.trim() !== ''
    ? value.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
    : ''
  if (id === '') id = fallback
  if (id === 'other') throw new Error(`${label} "other" is reserved`)
  return id
}

function normalizeGroups(raw, label) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error(`${label} must be an array`)
  if (raw.length > MAX_GROUPS) throw new Error(`${label} supports at most ${MAX_GROUPS} groups`)
  const used = new Set()
  const intermediate = []
  for (const [index, value] of raw.entries()) {
    if (!isRecord(value)) throw new Error(`${label}[${index}] must be an object`)
    const labelText = typeof value.label === 'string' && value.label.trim() !== ''
      ? value.label.trim().slice(0, 80)
      : `Module ${index + 1}`
    let id = sanitizeId(value.id, `m${index + 1}`, `${label}[${index}].id`)
    while (used.has(id)) id = `${id}-${index + 1}`
    used.add(id)
    if (value.paths !== undefined && !Array.isArray(value.paths)) {
      throw new Error(`${label}[${index}].paths must be an array`)
    }
    const paths = Array.isArray(value.paths)
      ? [...new Set(value.paths.map(path => cleanPath(path)).filter(Boolean))]
      : []
    let parent = null
    if (value.parent !== undefined && value.parent !== null) {
      if (typeof value.parent !== 'string' || value.parent.trim() === '') {
        throw new Error(`${label}[${index}].parent must be a group id`)
      }
      parent = value.parent.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
      if (parent === '') throw new Error(`${label}[${index}].parent must be a group id`)
    }
    intermediate.push({ id, label: labelText, paths, parent })
  }
  const byId = new Map(intermediate.map(group => [group.id, group]))
  for (const group of intermediate) {
    if (group.parent === null) continue
    if (group.parent === group.id) throw new Error(`${label}: group "${group.id}" cannot be its own parent`)
    if (!byId.has(group.parent)) {
      throw new Error(`${label}: group "${group.id}" names an unknown parent "${group.parent}"`)
    }
  }
  const children = new Map(intermediate.map(group => [group.id, []]))
  for (const group of intermediate) {
    if (group.parent !== null) children.get(group.parent).push(group.id)
  }
  const visiting = new Set()
  const visited = new Set()
  const checkCycle = group => {
    if (visited.has(group.id)) return
    if (visiting.has(group.id)) throw new Error(`${label}: parent relationships contain a cycle`)
    visiting.add(group.id)
    if (group.parent !== null) checkCycle(byId.get(group.parent))
    visiting.delete(group.id)
    visited.add(group.id)
  }
  for (const group of intermediate) checkCycle(group)
  for (const group of intermediate) {
    const childCount = children.get(group.id).length
    if (childCount > 0 && group.paths.length > 0) {
      throw new Error(`${label}: parent group "${group.id}" must not list paths; assign files to leaf groups`)
    }
    if (childCount === 0 && group.paths.length === 0) {
      throw new Error(`${label}: group "${group.id}" must contain a path`)
    }
  }
  return intermediate.map(group => ({
    id: group.id,
    label: group.label,
    paths: group.paths,
    parent: group.parent,
  }))
}

function normalizeGrouping(raw, label = 'grouping') {
  if (raw === undefined) return { mode: 'directory', groups: [] }
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const mode = raw.mode ?? 'directory'
  if (!GROUPING_MODES.includes(mode)) throw new Error(`${label}.mode must be directory or groups`)
  if (mode === 'directory') return { mode, groups: [] }
  return { mode, groups: normalizeGroups(raw.groups, `${label}.groups`) }
}

function normalizeClusters(raw, label) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error(`${label} must be an array`)
  if (raw.length > MAX_CLUSTERS) throw new Error(`${label} supports at most ${MAX_CLUSTERS} clusters`)
  const used = new Set()
  const parts = []
  for (const [index, value] of raw.entries()) {
    if (!isRecord(value)) throw new Error(`${label}[${index}] must be an object`)
    const labelText = typeof value.label === 'string' && value.label.trim() !== ''
      ? value.label.trim().slice(0, 80)
      : `Cluster ${index + 1}`
    let id = sanitizeId(value.id, `c${index + 1}`, `${label}[${index}].id`)
    while (used.has(id)) id = `${id}-${index + 1}`
    used.add(id)
    if (!Array.isArray(value.paths)) throw new Error(`${label}[${index}].paths must be an array`)
    const paths = [...new Set(value.paths.map(path => cleanPath(path)).filter(Boolean))]
    if (paths.length === 0) throw new Error(`${label}[${index}].paths must contain a path`)
    parts.push({ id, label: labelText, paths })
  }
  return parts
}

function normalizeClustering(raw, label = 'clustering') {
  if (raw === undefined) return defaultClustering()
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  for (const key of Object.keys(raw)) {
    if (!['enabled', 'active', 'parts'].includes(key)) throw new Error(`${label}.${key} is not supported`)
  }
  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') {
    throw new Error(`${label}.enabled must be a boolean`)
  }
  if (raw.active !== undefined && raw.active !== null && typeof raw.active !== 'string') {
    throw new Error(`${label}.active must be a cluster id or null`)
  }
  const parts = normalizeClusters(raw.parts, `${label}.parts`)
  let active = typeof raw.active === 'string' && raw.active.trim() !== '' ? raw.active.trim() : null
  if (active !== null && !parts.some(part => part.id === active)) active = null
  return { enabled: raw.enabled === true, active, parts }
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

function normalizeScoreMap(raw, label) {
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

function normalizeMarks(raw, label) {
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const result = {}
  for (const [selector, kind] of Object.entries(raw)) {
    if (kind === null) continue
    if (!MARK_KINDS.includes(kind)) throw new Error(`${label}[${selector}] must be planned or changed`)
    result[selectorValue(selector, label)] = kind
  }
  return result
}

function normalizeSettings(raw, label = 'settings') {
  if (raw === undefined) return defaultSettings()
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  const allowed = ['relevanceColoring', 'changeHighlighting', 'plannedColor', 'changedColor']
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) throw new Error(`${label}.${key} is not supported`)
  }
  const base = defaultSettings()
  if (raw.relevanceColoring !== undefined && typeof raw.relevanceColoring !== 'boolean') {
    throw new Error(`${label}.relevanceColoring must be a boolean`)
  }
  if (raw.changeHighlighting !== undefined && typeof raw.changeHighlighting !== 'boolean') {
    throw new Error(`${label}.changeHighlighting must be a boolean`)
  }
  return {
    relevanceColoring: raw.relevanceColoring ?? base.relevanceColoring,
    changeHighlighting: raw.changeHighlighting ?? base.changeHighlighting,
    plannedColor: raw.plannedColor === undefined
      ? base.plannedColor
      : colorValue(raw.plannedColor, `${label}.plannedColor`),
    changedColor: raw.changedColor === undefined
      ? base.changedColor
      : colorValue(raw.changedColor, `${label}.changedColor`),
  }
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

export function colorSnapshot(layer) {
  const colorOverrides = {}
  for (const [selector, style] of Object.entries(layer.style ?? {})) {
    if (style.color !== undefined) colorOverrides[selector] = style.color
  }
  return { mappingColor: layer.mapping.color, colorOverrides }
}

function isDefaultColorConfig(mappingColor, style) {
  if (mappingColor !== 'module') return false
  return Object.values(style ?? {}).every(entry => entry.color === undefined)
}

function isDefaultSnapshot(snapshot) {
  if (snapshot.mappingColor !== 'module') return false
  return Object.keys(snapshot.colorOverrides ?? {}).length === 0
}

function sameSnapshot(left, right) {
  const a = left.colorOverrides ?? {}
  const b = right.colorOverrides ?? {}
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (left.mappingColor !== right.mappingColor || aKeys.length !== bKeys.length) return false
  return aKeys.every(key => b[key] === a[key])
}

function normalizeColorSnapshot(raw, label) {
  if (raw === undefined || raw === null) return null
  if (!isRecord(raw)) throw new Error(`${label} must be an object`)
  if (!COLOR_METRICS.includes(raw.mappingColor)) {
    throw new Error(`${label}.mappingColor must be one of ${COLOR_METRICS.join(', ')}`)
  }
  const colorOverrides = {}
  if (raw.colorOverrides !== undefined) {
    if (!isRecord(raw.colorOverrides)) throw new Error(`${label}.colorOverrides must be an object`)
    for (const [selector, color] of Object.entries(raw.colorOverrides)) {
      if (color === null) continue
      colorOverrides[selectorValue(selector, label)] = colorValue(color, `${label}.colorOverrides[${selector}]`)
    }
  }
  return { mappingColor: raw.mappingColor, colorOverrides }
}

function normalizePalette(raw, label, mapping, style) {
  let previous = null
  if (isRecord(raw) && raw.previous !== undefined && raw.previous !== null) {
    previous = normalizeColorSnapshot(raw.previous, `${label}.previous`)
    if (previous !== null && isDefaultSnapshot(previous)) previous = null
  }
  const mode = isDefaultColorConfig(mapping.color, style) ? 'default' : 'custom'
  return { mode, previous }
}

function applyColorSnapshot(layer, snapshot) {
  layer.mapping = { ...layer.mapping, color: snapshot.mappingColor }
  for (const [selector, style] of Object.entries(layer.style ?? {})) {
    if (style.color === undefined) continue
    delete style.color
    if (Object.keys(style).length === 0) delete layer.style[selector]
  }
  for (const [selector, color] of Object.entries(snapshot.colorOverrides ?? {})) {
    layer.style[selector] = { ...(layer.style[selector] ?? {}), color }
  }
}

function deriveViewLevel(granularity, grouping, collapsed, expanded) {
  if (granularity === 'function' && expanded.length > 0) return 'function'
  if (grouping.mode === 'groups') {
    const parents = new Set(grouping.groups
      .filter(group => group.parent !== null)
      .map(group => group.parent))
    const leaves = grouping.groups
      .filter(group => !parents.has(group.id))
      .map(group => `group:${group.id}`)
    leaves.push('group:other')
    if (leaves.every(selector => collapsed.includes(selector))) return 'module'
    return 'file'
  }
  return 'file'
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
  const style = normalizeStyle(raw.style, `${label}.style`)
  const palette = normalizePalette(raw.palette, `${label}.palette`, mapping, style)
  const grouping = normalizeGrouping(raw.grouping, `${label}.grouping`)
  const collapsed = stringList(raw.collapsed, `${label}.collapsed`)
  const expanded = stringList(raw.expanded, `${label}.expanded`)
  const viewLevel = VIEW_LEVELS.includes(raw.viewLevel)
    ? raw.viewLevel
    : deriveViewLevel(granularity, grouping, collapsed, expanded)
  return {
    mapping,
    sort,
    sortDir,
    grouping,
    granularity,
    viewLevel,
    locked: raw.locked === true,
    collapsed,
    expanded,
    hidden: stringList(raw.hidden, `${label}.hidden`),
    emphasis: normalizeEmphasis(raw.emphasis, `${label}.emphasis`),
    style,
    scores: normalizeScoreMap(raw.scores, `${label}.scores`),
    importance: normalizeScoreMap(raw.importance, `${label}.importance`),
    notes: normalizeNotes(raw.notes, `${label}.notes`),
    filters: normalizeFilters(raw.filters, `${label}.filters`),
    focus,
    settings: normalizeSettings(raw.settings, `${label}.settings`),
    marks: normalizeMarks(raw.marks, `${label}.marks`),
    clustering: normalizeClustering(raw.clustering, `${label}.clustering`),
    palette,
  }
}

function normalizeOrganization(raw) {
  const statuses = ['idle', 'working', 'done', 'failed']
  const sources = ['model', 'cache', 'migration']
  if (!isRecord(raw)) {
    return { status: 'idle', error: null, source: null, updatedAt: null }
  }
  return {
    status: statuses.includes(raw.status) ? raw.status : 'idle',
    error: typeof raw.error === 'string' ? raw.error.slice(0, 1000) : null,
    source: sources.includes(raw.source) ? raw.source : null,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : null,
  }
}

function migrateStateV1(raw, fallback) {
  const oldLayers = isRecord(raw.layers) ? raw.layers : {}
  const latest = normalizeLayer(oldLayers.auto, 'layers.latest')
  const archive = oldLayers.manual === undefined || oldLayers.manual === null
    ? null
    : normalizeLayer(oldLayers.manual, 'layers.archive')
  const activeLayer = raw.activeLayer === 'manual' && archive !== null ? 'archive' : 'latest'
  return {
    version: STATE_VERSION,
    sessionId: raw.sessionId ?? fallback.sessionId,
    cwd: raw.cwd ?? fallback.cwd,
    repo: typeof raw.repo === 'string' ? raw.repo : (raw.cwd ?? fallback.cwd),
    attached: raw.attached !== false,
    activeLayer,
    revision: Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    layers: { latest, archive },
    archiveUpdatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : null,
    organization: {
      status: 'done',
      error: null,
      source: 'migration',
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    },
  }
}

export function normalizeState(raw, fallback = {}) {
  if (!isRecord(raw)) throw new Error('map state must be an object')
  const version = Number(raw.version)
  if (version === 1) return migrateStateV1(raw, fallback)
  if (version !== STATE_VERSION) throw new Error(`unsupported map state version: ${String(raw.version)}`)
  const sessionId = typeof raw.sessionId === 'string' ? raw.sessionId : fallback.sessionId
  if (!sessionId) throw new Error('map state is missing sessionId')
  const cwd = typeof raw.cwd === 'string' ? raw.cwd : fallback.cwd
  if (!cwd) throw new Error('map state is missing cwd')
  const layers = isRecord(raw.layers) ? raw.layers : {}
  const latest = normalizeLayer(layers.latest, 'layers.latest')
  const archive = layers.archive === undefined || layers.archive === null
    ? null
    : normalizeLayer(layers.archive, 'layers.archive')
  let activeLayer = raw.activeLayer === 'archive' ? 'archive' : 'latest'
  if (activeLayer === 'archive' && archive === null) activeLayer = 'latest'
  return {
    version: STATE_VERSION,
    sessionId,
    cwd,
    repo: typeof raw.repo === 'string' ? raw.repo : cwd,
    attached: raw.attached !== false,
    activeLayer,
    revision: Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    layers: { latest, archive },
    archiveUpdatedAt: Number.isFinite(raw.archiveUpdatedAt) ? raw.archiveUpdatedAt : null,
    organization: normalizeOrganization(raw.organization),
  }
}

export function cloneLayer(layer) {
  return structuredClone(layer)
}

function targetLayerFor(state, layer) {
  const target = layer === undefined ? state.activeLayer : layer
  if (!LAYER_VIEWS.includes(target)) throw new Error('layer must be latest or archive')
  if (state.layers[target] === null || state.layers[target] === undefined) {
    throw new Error('the archive is empty; save Latest to archive first')
  }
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
  const beforeColor = colorSnapshot(current)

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
  if (patch.importance !== undefined) {
    if (!Array.isArray(patch.importance)) throw new Error('patch.importance must be an array')
    next.importance = { ...next.importance }
    for (const entry of patch.importance) {
      if (!isRecord(entry)) throw new Error('patch.importance entries must be objects')
      const selector = selectorValue(entry.path, 'patch.importance.path')
      if (entry.score === null) delete next.importance[selector]
      else {
        const score = Number(entry.score)
        if (!Number.isFinite(score) || score < 0 || score > 1) throw new Error('patch.importance.score must be between 0 and 1')
        next.importance[selector] = score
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
  if (patch.settings !== undefined) {
    if (!isRecord(patch.settings)) throw new Error('patch.settings must be an object')
    next.settings = normalizeSettings({ ...(next.settings ?? {}), ...patch.settings }, 'patch.settings')
  }
  if (patch.marks !== undefined) {
    if (!Array.isArray(patch.marks)) throw new Error('patch.marks must be an array')
    next.marks = { ...(next.marks ?? {}) }
    for (const entry of patch.marks) {
      if (!isRecord(entry)) throw new Error('patch.marks entries must be objects')
      const selector = selectorValue(entry.path, 'patch.marks.path')
      if (entry.kind === null) delete next.marks[selector]
      else if (MARK_KINDS.includes(entry.kind)) next.marks[selector] = entry.kind
      else throw new Error('patch.marks.kind must be planned, changed, or null')
    }
  }
  if (patch.clustering !== undefined) {
    if (!isRecord(patch.clustering)) throw new Error('patch.clustering must be an object')
    next.clustering = normalizeClustering({ ...(next.clustering ?? defaultClustering()), ...patch.clustering }, 'patch.clustering')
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
  if (patch.locked !== undefined) {
    if (typeof patch.locked !== 'boolean') throw new Error('patch.locked must be a boolean')
    next.locked = patch.locked
  }
  if (patch.viewLevel !== undefined) {
    if (!VIEW_LEVELS.includes(patch.viewLevel)) throw new Error('patch.viewLevel must be module, file, or function')
    next.viewLevel = patch.viewLevel
  }
  next = normalizeLayer(next, `layers.${target}`)
  const afterColor = colorSnapshot(next)
  if (!sameSnapshot(beforeColor, afterColor)) {
    next.palette = normalizePalette(
      { previous: beforeColor },
      `layers.${target}.palette`,
      next.mapping,
      next.style,
    )
  }
  state.layers[target] = next
  state.revision += 1
  state.updatedAt = Date.now()
  return { state, target, layer: next }
}

export function toggleLayerPalette(state, layerName) {
  const target = targetLayerFor(state, layerName)
  const current = state.layers[target]
  const next = cloneLayer(current)
  const defaultActive = isDefaultColorConfig(next.mapping.color, next.style)
  if (defaultActive) {
    if (next.palette?.previous === null || next.palette?.previous === undefined) {
      throw new Error('there is no previous palette to restore')
    }
    applyColorSnapshot(next, next.palette.previous)
    next.palette = normalizePalette(
      { previous: next.palette.previous },
      `layers.${target}.palette`,
      next.mapping,
      next.style,
    )
  } else {
    const currentColor = colorSnapshot(next)
    next.mapping = { ...next.mapping, color: 'module' }
    applyColorSnapshot(next, { mappingColor: 'module', colorOverrides: {} })
    next.palette = normalizePalette(
      { previous: currentColor },
      `layers.${target}.palette`,
      next.mapping,
      next.style,
    )
  }
  const layer = normalizeLayer(next, `layers.${target}`)
  state.layers[target] = layer
  state.revision += 1
  state.updatedAt = Date.now()
  return { state, target, layer }
}

export function saveArchive(state) {
  state.layers.archive = cloneLayer(state.layers.latest)
  state.archiveUpdatedAt = Date.now()
  state.revision += 1
  state.updatedAt = Date.now()
  return state
}

export function restoreArchive(state) {
  if (state.layers.archive === null || state.layers.archive === undefined) {
    throw new Error('the archive is empty; save Latest to archive first')
  }
  state.layers.latest = cloneLayer(state.layers.archive)
  state.activeLayer = 'latest'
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
