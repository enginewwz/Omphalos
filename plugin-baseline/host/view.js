import { dominantType, ensureFunctions } from './scan.js'
import { cleanPath } from './util.js'

export const FOCUS_COLOR = '#22d3ee'
export const RELATED_COLOR = '#a78bfa'
export const CONTEXT_COLOR = '#f59e0b'
const EMPHASIS_SCORE = { focus: 1, related: 0.6, context: 0.25 }
const EMPHASIS_HEIGHT = { focus: 2, related: 1.4, context: 1.12 }
const DOCUMENT_TYPES = new Set(['md', 'txt', 'text', 'rst', 'adoc', 'org', 'tex'])
const METRIC_LOW = '#bae6fd'
const METRIC_HIGH = '#1d4ed8'

export const FILE_TYPE_COLORS = {
  ts: '#3b82f6',
  js: '#eab308',
  py: '#22c55e',
  go: '#06b6d4',
  rs: '#b45309',
  java: '#8b5cf6',
  kotlin: '#f472b6',
  cpp: '#60a5fa',
  c: '#93c5fd',
  cs: '#a78bfa',
  ruby: '#e11d48',
  php: '#7c3aed',
  swift: '#f97316',
  md: '#64748b',
  json: '#d97706',
  yaml: '#ca8a04',
  toml: '#a16207',
  html: '#f43f5e',
  css: '#ec4899',
  shell: '#84cc16',
  sql: '#f472b6',
  docker: '#0ea5e9',
  config: '#94a3b8',
  text: '#94a3b8',
  none: '#cbd5e1',
  other: '#64748b',
}

const MODULE_COLORS = [
  '#38bdf8', '#a78bfa', '#f472b6', '#facc15',
  '#4ade80', '#fb923c', '#60a5fa', '#f87171',
]

function hashString(value) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function colorForType(type) {
  return FILE_TYPE_COLORS[type] ?? FILE_TYPE_COLORS.other
}

export function colorForModule(moduleKey) {
  return MODULE_COLORS[hashString(String(moduleKey ?? 'other')) % MODULE_COLORS.length]
}

function parseHex(color) {
  const value = String(color).trim()
  if (!value.startsWith('#')) return undefined
  let hex = value.slice(1)
  if (hex.length === 3) hex = hex.split('').map(char => char + char).join('')
  if (hex.length === 4) hex = hex.slice(0, 3).split('').map(char => char + char).join('')
  if (hex.length === 6 || hex.length === 8) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ]
  }
  return undefined
}

function toHex(value) {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')
}

export function mixColor(left, right, amount) {
  const a = parseHex(left)
  const b = parseHex(right)
  if (!a || !b) return amount > 0.5 ? right : left
  const t = Math.max(0, Math.min(1, amount))
  return `#${toHex(a[0] + (b[0] - a[0]) * t)}${toHex(a[1] + (b[1] - a[1]) * t)}${toHex(a[2] + (b[2] - a[2]) * t)}`
}

function ancestorsOf(path) {
  const parts = cleanPath(path).split('/').filter(Boolean)
  const result = []
  for (let index = 1; index < parts.length; index += 1) {
    result.push(parts.slice(0, index).join('/'))
  }
  return result
}

function selectorsFor(node) {
  if (node.kind === 'root') return []
  if (node.kind === 'group') return [node.selector]
  if (node.kind === 'function') {
    const base = node.base
    const parentFile = base?.path ?? ''
    const result = [...ancestorsOf(parentFile)]
    if (node.groupSelector !== undefined) result.push(node.groupSelector)
    result.push(parentFile, node.selector)
    return result
  }
  const result = [...ancestorsOf(node.path)]
  if (node.groupSelector !== undefined) result.push(node.groupSelector)
  result.push(node.selector)
  return result
}

function contextFor(layer, selectors) {
  let emphasis
  let color
  let height
  let score
  for (const selector of selectors) {
    const nextEmphasis = layer.emphasis[selector]
    if (nextEmphasis !== undefined) emphasis = nextEmphasis
    const style = layer.style[selector]
    if (style !== undefined) {
      if (style.color !== undefined) color = style.color
      if (style.height !== undefined) height = style.height
    }
    if (Object.hasOwn(layer.scores, selector)) score = layer.scores[selector]
  }
  return { emphasis, color, height, score }
}

function applyStyle(node, layer, selectors) {
  const context = contextFor(layer, selectors)
  node.emphasis = context.emphasis
  node.score = context.score ?? (context.emphasis ? EMPHASIS_SCORE[context.emphasis] : 0)
  node.heightFactor = context.height ?? (context.emphasis ? EMPHASIS_HEIGHT[context.emphasis] : 1)
  node.colorOverride = context.color ?? (
    context.emphasis === 'focus' ? FOCUS_COLOR
      : context.emphasis === 'related' ? RELATED_COLOR
        : context.emphasis === 'context' ? undefined
          : undefined
  )
  node.ownEmphasis = layer.emphasis[node.selector]
  const ownStyle = layer.style[node.selector]
  node.ownColor = ownStyle?.color
  node.ownHeight = ownStyle?.height
  node.note = layer.notes?.[node.selector]
  node.focused = layer.focus === node.selector
}

function hiddenFor(layer, selector) {
  const hidden = layer.hidden
  if (hidden.length === 0) return false
  if (hidden.includes(selector)) return true
  const path = selector.split('#')[0]
  const parts = cleanPath(path).split('/').filter(Boolean)
  for (let index = 1; index < parts.length; index += 1) {
    if (hidden.includes(parts.slice(0, index).join('/'))) return true
  }
  for (let index = 1; index <= parts.length; index += 1) {
    if (hidden.includes(parts.slice(0, index).join('/'))) return true
  }
  return false
}

function groupSelector(group) {
  return `group:${group.id}`
}

export function isDocumentationFile(node) {
  return DOCUMENT_TYPES.has(String(node.fileType ?? ''))
}

function visibleFile(base, layer, groupSelectorValue) {
  if (hiddenFor(layer, base.path)) return false
  if (layer.filters?.hideDocuments === true && isDocumentationFile(base)) return false
  if (groupSelectorValue !== undefined && layer.hidden.includes(groupSelectorValue)) return false
  return true
}

async function makeFileNode(ctx, base, options = {}) {
  if (!visibleFile(base, ctx.layer, options.groupSelector)) return null
  const fileType = base.fileType
  const moduleKey = options.groupSelector !== undefined ? options.groupSelector.slice(6) : (base.module ?? base.path.split('/')[0])
  const selectors = [
    ...ancestorsOf(base.path),
    ...(options.groupSelector !== undefined ? [options.groupSelector] : []),
    base.selector,
  ]
  let children = []
  let expanded = false
  if (ctx.layer.granularity === 'function' && ctx.layer.expanded.includes(base.selector)) {
    const functions = await ensureFunctions(ctx.cwd, base)
    for (const fn of functions) {
      if (hiddenFor(ctx.layer, fn.selector)) continue
      const functionSelectors = [
        ...ancestorsOf(base.path),
        ...(options.groupSelector !== undefined ? [options.groupSelector] : []),
        base.selector,
        fn.selector,
      ]
      const node = {
        id: fn.id,
        selector: fn.selector,
        kind: 'function',
        label: fn.label,
        path: fn.path,
        fileType,
        moduleKey,
        loc: fn.loc,
        bytes: fn.bytes,
        functions: 1,
        line: fn.line,
        endLine: fn.endLine,
        children: [],
        base: fn,
        groupSelector: options.groupSelector,
        selectors: functionSelectors,
      }
      applyStyle(node, ctx.layer, functionSelectors)
      children.push(node)
    }
    if (children.length > 0) expanded = true
  }
  const node = {
    id: base.id,
    selector: base.selector,
    kind: 'file',
    label: base.label,
    path: base.path,
    fileType,
    moduleKey,
    loc: base.loc,
    bytes: base.bytes,
    functions: Number(base.functionCount ?? 0),
    children,
    base,
    groupSelector: options.groupSelector,
    selectors,
    collapsed: false,
    expanded,
  }
  applyStyle(node, ctx.layer, selectors)
  return node
}

function visibleMetricsForDirectory(ctx, base) {
  let fileCount = 0
  let loc = 0
  let bytes = 0
  let functions = 0
  const typeCounts = {}
  const visit = node => {
    if (hiddenFor(ctx.layer, node.path)) return
    if (node.kind === 'file') {
      if (ctx.layer.filters?.hideDocuments === true && isDocumentationFile(node)) return
      fileCount += 1
      loc += node.loc
      bytes += node.bytes
      functions += Number(node.functionCount ?? 0)
      typeCounts[node.fileType] = (typeCounts[node.fileType] ?? 0) + 1
      return
    }
    for (const child of node.children) visit(child)
  }
  for (const child of base.children) visit(child)
  return { fileCount, loc, bytes, functions, typeCounts, fileType: dominantType(typeCounts) }
}

async function makeDirectoryNode(ctx, base) {
  if (hiddenFor(ctx.layer, base.path)) return null
  const selector = base.selector
  const selectors = [...ancestorsOf(base.path), selector]
  if (ctx.layer.collapsed.includes(selector)) {
    const metrics = visibleMetricsForDirectory(ctx, base)
    if (metrics.fileCount === 0) return null
    const node = {
      id: base.id,
      selector,
      kind: 'dir',
      label: base.label,
      path: base.path,
      fileType: metrics.fileType,
      moduleKey: base.path.split('/')[0],
      loc: metrics.loc,
      bytes: metrics.bytes,
      functions: metrics.functions,
      children: [],
      base,
      selectors,
      collapsed: true,
      expanded: false,
      fileCount: metrics.fileCount,
      typeCounts: metrics.typeCounts,
    }
    applyStyle(node, ctx.layer, selectors)
    return node
  }
  const children = []
  for (const child of base.children) {
    if (child.kind === 'dir') {
      const node = await makeDirectoryNode(ctx, child)
      if (node) children.push(node)
    } else if (child.kind === 'file') {
      const node = await makeFileNode(ctx, child)
      if (node) children.push(node)
    }
  }
  if (children.length === 0) return null
  const node = {
    id: base.id,
    selector,
    kind: 'dir',
    label: base.label,
    path: base.path,
    fileType: dominantType(base.typeCounts),
    moduleKey: base.path.split('/')[0],
    loc: base.loc,
    bytes: base.bytes,
    functions: children.reduce((sum, child) => sum + Number(child.functions ?? 0), 0),
    children,
    base,
    selectors,
    collapsed: false,
    expanded: false,
  }
  applyStyle(node, ctx.layer, selectors)
  return node
}

function aggregateFiles(ctx, files) {
  let loc = 0
  let bytes = 0
  let functions = 0
  const typeCounts = {}
  for (const file of files) {
    loc += file.loc
    bytes += file.bytes
    functions += Number(file.functionCount ?? 0)
    typeCounts[file.fileType] = (typeCounts[file.fileType] ?? 0) + 1
  }
  return { loc, bytes, functions, typeCounts, fileCount: files.length, fileType: dominantType(typeCounts) }
}

async function buildGroupedRoot(ctx) {
  const { base, layer } = ctx
  const files = [...base.files.values()].sort((left, right) => left.path.localeCompare(right.path))
  const groups = layer.grouping.groups
  const assignments = new Map(groups.map(group => [group.id, []]))
  const other = []
  for (const file of files) {
    let assigned = false
    for (const group of groups) {
      if (group.paths.some(path => file.path === path || file.path.startsWith(`${path}/`))) {
        assignments.get(group.id).push(file)
        assigned = true
        break
      }
    }
    if (!assigned) other.push(file)
  }
  const entries = []
  for (const group of groups) {
    entries.push({ id: group.id, label: group.label, files: assignments.get(group.id), other: false, definition: group })
  }
  if (other.length > 0) {
    entries.push({ id: 'other', label: 'Other', files: other, other: true, definition: null })
  }
  const rootChildren = []
  for (const entry of entries) {
    const selector = `group:${entry.id}`
    if (layer.hidden.includes(selector)) continue
    const visible = entry.files.filter(file => visibleFile(file, layer, selector))
    const metrics = aggregateFiles(ctx, visible)
    if (metrics.fileCount === 0) continue
    const children = []
    if (!layer.collapsed.includes(selector)) {
      for (const file of visible) {
        const node = await makeFileNode(ctx, file, { groupSelector: selector })
        if (node) children.push(node)
      }
    }
    if (children.length === 0 && layer.collapsed.includes(selector) === false) {
      continue
    }
    const selectors = [selector]
    const node = {
      id: `group:${entry.id}`,
      selector,
      kind: 'group',
      label: entry.label,
      path: '',
      fileType: metrics.fileType,
      moduleKey: entry.id,
      loc: metrics.loc,
      bytes: metrics.bytes,
      functions: metrics.functions,
      children,
      fileCount: metrics.fileCount,
      groupId: entry.id,
      group: entry.definition,
      other: entry.other,
      selectors,
      collapsed: layer.collapsed.includes(selector),
      expanded: false,
    }
    applyStyle(node, layer, selectors)
    rootChildren.push(node)
  }
  return rootChildren
}

async function buildDirectoryRoot(ctx) {
  const children = []
  const rootNode = ctx.base.root
  for (const child of rootNode.children) {
    if (child.kind === 'dir') {
      const node = await makeDirectoryNode(ctx, child)
      if (node) children.push(node)
    } else if (child.kind === 'file') {
      const node = await makeFileNode(ctx, child)
      if (node) children.push(node)
    }
  }
  return children
}

function sortValue(node, sort) {
  if (sort === 'name') return String(node.label ?? node.selector ?? '').toLowerCase()
  if (sort === 'score') return Number(node.score ?? 0)
  if (sort === 'bytes') return Number(node.bytes ?? 0)
  return Number(node.loc ?? 0)
}

function sortTree(node, layer) {
  if (node.children.length === 0) return
  const direction = layer.sortDir === 'asc' ? 1 : -1
  node.children.sort((left, right) => {
    const a = sortValue(left, layer.sort)
    const b = sortValue(right, layer.sort)
    if (typeof a === 'string' || typeof b === 'string') {
      const order = String(a).localeCompare(String(b))
      if (order !== 0) return order * direction
    } else if (a !== b) {
      return (a - b) * direction
    }
    return String(left.label).localeCompare(String(right.label))
  })
  for (const child of node.children) sortTree(child, layer)
}

function leafNodes(root) {
  const leaves = []
  const visit = node => {
    if (node.kind !== 'root' && node.children.length === 0) leaves.push(node)
    for (const child of node.children) visit(child)
  }
  visit(root)
  return leaves
}

function metricValue(node, metric) {
  if (metric === 'score') return Number(node.score ?? 0)
  if (metric === 'bytes') return Number(node.bytes ?? 0)
  if (metric === 'loc') return Number(node.loc ?? 0)
  if (metric === 'functions') return Number(node.functions ?? 0)
  return 0
}

function baseColor(node, mapping, ranges) {
  if (node.colorOverride) return node.colorOverride
  const color = mapping.color
  if (color === 'fileType') return colorForType(node.fileType)
  if (color === 'module') return colorForModule(node.moduleKey)
  if (color === 'score') return mixColor(METRIC_LOW, METRIC_HIGH, Number(node.score ?? 0))
  const value = color === 'bytes' ? node.bytes : node.loc
  const range = ranges[color] ?? { min: 0, max: 1 }
  const span = range.max - range.min
  const amount = span <= 0 ? 0.5 : (value - range.min) / span
  return mixColor(METRIC_LOW, METRIC_HIGH, Math.max(0, Math.min(1, amount)))
}

function minMax(values) {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const value of values) {
    if (value < min) min = value
    if (value > max) max = value
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 }
  return { min, max }
}

function finalize(root, layer) {
  const leaves = leafNodes(root)
  const ranges = {
    loc: minMax(leaves.map(node => metricValue(node, 'loc'))),
    bytes: minMax(leaves.map(node => metricValue(node, 'bytes'))),
  }
  for (const leaf of leaves) {
    leaf.isLeaf = true
    leaf.area = Math.max(0, metricValue(leaf, layer.mapping.area))
    leaf.height = Math.max(0, metricValue(leaf, layer.mapping.height))
    leaf.color = baseColor(leaf, layer.mapping, ranges)
  }
  const stats = { visibleFiles: 0, visibleFunctions: 0, visibleLoc: 0, visibleBytes: 0, leaves: leaves.length }
  const walk = node => {
    for (const child of node.children) walk(child)
    if (node.kind === 'file') {
      stats.visibleFiles += 1
      stats.visibleLoc += Number(node.loc ?? 0)
      stats.visibleBytes += Number(node.bytes ?? 0)
      stats.visibleFunctions += Number(node.functions ?? 0)
      if (node.children.length > 0) {
        node.area = Math.max(0, metricValue(node, layer.mapping.area))
        node.height = 0
      }
    } else if (node.kind === 'group' || node.kind === 'dir') {
      if (node.children.length > 0) {
        node.area = node.children.reduce((sum, child) => sum + (child.area ?? 0), 0)
        node.height = 0
      } else {
        stats.visibleFiles += Number(node.fileCount ?? 0)
        stats.visibleLoc += Number(node.loc ?? 0)
        stats.visibleBytes += Number(node.bytes ?? 0)
        stats.visibleFunctions += Number(node.functions ?? 0)
      }
    }
  }
  for (const child of root.children) walk(child)
  return { ranges, stats }
}

function legendFor(layer, leaves) {
  const color = layer.mapping.color
  if (color === 'fileType') {
    const counts = new Map()
    for (const leaf of leaves) counts.set(leaf.fileType, (counts.get(leaf.fileType) ?? 0) + 1)
    return {
      kind: 'fileType',
      entries: [...counts.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .slice(0, 8)
        .map(([type, count]) => ({ key: type, label: type, color: colorForType(type), count })),
    }
  }
  if (color === 'module') {
    const counts = new Map()
    for (const leaf of leaves) counts.set(leaf.moduleKey, (counts.get(leaf.moduleKey) ?? 0) + 1)
    return {
      kind: 'module',
      entries: [...counts.entries()]
        .sort((left, right) => right[1] - left[1] || String(left[0]).localeCompare(String(right[0])))
        .slice(0, 8)
        .map(([key, count]) => ({ key, label: String(key), color: colorForModule(key), count })),
    }
  }
  const isScore = color === 'score'
  const values = leaves.map(leaf => isScore ? leaf.score : (color === 'bytes' ? leaf.bytes : leaf.loc))
  const range = minMax(values)
  return {
    kind: 'metric',
    metric: color,
    low: METRIC_LOW,
    high: METRIC_HIGH,
    min: isScore ? 0 : range.min,
    max: isScore ? 1 : range.max,
  }
}

function hiddenItemsFor(layer, base) {
  return layer.hidden.map(selector => {
    if (selector.startsWith('group:')) {
      const id = selector.slice(6)
      const group = layer.grouping.groups.find(entry => entry.id === id)
      return { selector, label: group?.label ?? id, kind: 'group', resolved: group !== undefined }
    }
    const hash = selector.indexOf('#')
    const path = hash === -1 ? selector : selector.slice(0, hash)
    const baseNode = base.byPath.get(path)
    if (baseNode === undefined) {
      return { selector, label: selector, kind: 'unknown', resolved: false }
    }
    if (hash !== -1) {
      return { selector, label: selector.slice(hash + 1).split('@')[0], kind: 'function', resolved: true }
    }
    return { selector, label: baseNode.label, kind: baseNode.kind, resolved: true }
  })
}

async function preloadFunctionCounts(ctx, layer) {
  if (layer.mapping.height !== 'functions') return
  const pending = [...ctx.base.files.values()].filter(file => !(layer.filters?.hideDocuments === true && isDocumentationFile(file)))
  const worker = async () => {
    while (pending.length > 0) {
      const file = pending.shift()
      await ensureFunctions(ctx.cwd, file)
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, worker))
}

export async function buildView({ base, layer, cwd }) {
  const ctx = { base, layer, cwd }
  await preloadFunctionCounts(ctx, layer)
  const isGrouped = layer.grouping.mode === 'groups'
  const rootChildren = isGrouped ? await buildGroupedRoot(ctx) : await buildDirectoryRoot(ctx)
  const root = {
    id: 'root',
    selector: '',
    kind: 'root',
    label: base.root.label,
    path: '',
    fileType: 'other',
    moduleKey: '',
    loc: base.root.loc,
    bytes: base.root.bytes,
    children: rootChildren,
    base: base.root,
    selectors: [],
    collapsed: false,
    expanded: false,
  }
  sortTree(root, layer)
  const { ranges, stats } = finalize(root, layer)
  const leaves = leafNodes(root)
  return {
    tree: root,
    legend: legendFor(layer, leaves),
    stats: {
      ...stats,
      totalFiles: base.stats.files,
      totalLoc: base.stats.loc,
      hidden: layer.hidden.length,
    },
    hiddenItems: hiddenItemsFor(layer, base),
    ranges,
    layer,
  }
}
