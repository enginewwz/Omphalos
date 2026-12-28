import { dominantType, ensureFunctions } from './scan.js'
import { cleanPath } from './util.js'

export const FOCUS_COLOR = '#22d3ee'
export const RELATED_COLOR = '#a78bfa'
export const CONTEXT_COLOR = '#f59e0b'
const EMPHASIS_SCORE = { focus: 1, related: 0.6, context: 0.25 }
const EMPHASIS_HEIGHT = { focus: 2, related: 1.4, context: 1.12 }
const DOCUMENT_TYPES = new Set(['md', 'txt', 'text', 'rst', 'adoc', 'org', 'tex'])
const OTHER_MODULE_COLOR = '#94a3b8'
const MAX_MODULE_AREA_RATIO = 4
const MODULE_PALETTE_SATURATION = 0.62
const MODULE_PALETTE_LIGHTNESS = 0.56
const MARK_PRIORITY = { planned: 1, changed: 2 }
const CLUSTER_PLATFORM_COLORS = ['#60a5fa', '#f59e0b', '#34d399', '#f472b6', '#a78bfa', '#fb7185', '#22d3ee', '#facc15']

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

const METRIC_GRADIENTS = {
  loc: ['#bae6fd', '#1d4ed8'],
  bytes: ['#bae6fd', '#1d4ed8'],
  score: ['#e2e8f0', '#60a5fa', '#f59e0b'],
  importance: ['#e2e8f0', '#a78bfa', '#7c3aed'],
  hotness: ['#dbeafe', '#fbbf24', '#dc2626'],
}

function gradientStops(metric) {
  return METRIC_GRADIENTS[metric] ?? METRIC_GRADIENTS.loc
}

function hashString(value) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function hslToHex(hue, saturation, lightness) {
  const h = ((hue % 360) + 360) % 360
  const s = Math.max(0, Math.min(1, saturation))
  const l = Math.max(0, Math.min(1, lightness))
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs((h / 60) % 2 - 1))
  const m = l - c / 2
  let rgb
  if (h < 60) rgb = [c, x, 0]
  else if (h < 120) rgb = [x, c, 0]
  else if (h < 180) rgb = [0, c, x]
  else if (h < 240) rgb = [0, x, c]
  else if (h < 300) rgb = [x, 0, c]
  else rgb = [c, 0, x]
  return `#${rgb.map(channel => toHex((channel + m) * 255)).join('')}`
}

export function colorForType(type) {
  return FILE_TYPE_COLORS[type] ?? FILE_TYPE_COLORS.other
}

export function colorForModule(moduleKey) {
  const key = String(moduleKey ?? 'other')
  if (key === 'other') return OTHER_MODULE_COLOR
  return hslToHex(hashString(key) % 360, MODULE_PALETTE_SATURATION, MODULE_PALETTE_LIGHTNESS)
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

function colorFromStops(stops, amount) {
  const t = Math.max(0, Math.min(1, Number(amount) || 0))
  if (stops.length === 1) return stops[0]
  const position = t * (stops.length - 1)
  const index = Math.min(stops.length - 2, Math.floor(position))
  return mixColor(stops[index], stops[index + 1], position - index)
}

function ancestorsOf(path) {
  const parts = cleanPath(path).split('/').filter(Boolean)
  const result = []
  for (let index = 1; index < parts.length; index += 1) {
    result.push(parts.slice(0, index).join('/'))
  }
  return result
}

function contextFor(layer, selectors) {
  let emphasis
  let color
  let height
  let score
  let importance
  let markKind
  for (const selector of selectors) {
    const nextEmphasis = layer.emphasis[selector]
    if (nextEmphasis !== undefined) emphasis = nextEmphasis
    const style = layer.style[selector]
    if (style !== undefined) {
      if (style.color !== undefined) color = style.color
      if (style.height !== undefined) height = style.height
    }
    if (Object.hasOwn(layer.scores, selector)) score = layer.scores[selector]
    if (Object.hasOwn(layer.importance ?? {}, selector)) importance = layer.importance[selector]
    const mark = layer.marks?.[selector]
    if (mark !== undefined) markKind = mark
  }
  return { emphasis, color, height, score, importance, markKind }
}

function markColorFor(layer, markKind) {
  if (markKind === 'planned') return layer.settings?.plannedColor ?? '#f59e0b'
  if (markKind === 'changed') return layer.settings?.changedColor ?? '#22c55e'
  return undefined
}

function applyStyle(node, layer, selectors) {
  const context = contextFor(layer, selectors)
  node.emphasis = context.emphasis
  node.score = context.score ?? (context.emphasis ? EMPHASIS_SCORE[context.emphasis] : 0)
  node.scoreDefined = context.score !== undefined
  node.importance = context.importance
  node.importanceDefined = context.importance !== undefined
  node.heightFactor = context.height ?? (context.emphasis ? EMPHASIS_HEIGHT[context.emphasis] : 1)
  node.colorOverride = context.color ?? (
    context.emphasis === 'focus' ? FOCUS_COLOR
      : context.emphasis === 'related' ? RELATED_COLOR
        : undefined
  )
  node.ownEmphasis = layer.emphasis[node.selector]
  const ownStyle = layer.style[node.selector]
  node.ownColor = ownStyle?.color
  node.ownHeight = ownStyle?.height
  node.note = layer.notes?.[node.selector]
  node.focused = layer.focus === node.selector
  node.markKind = context.markKind ?? null
  node.markColor = markColorFor(layer, node.markKind)
  node.ownMarkKind = layer.marks?.[node.selector] ?? null
  node.ownMarkColor = markColorFor(layer, node.ownMarkKind)
}

function hiddenFor(layer, selector) {
  const hidden = layer.hidden
  if (hidden.length === 0) return false
  if (hidden.includes(selector)) return true
  const path = selector.split('#')[0]
  const parts = cleanPath(path).split('/').filter(Boolean)
  for (let index = 1; index <= parts.length; index += 1) {
    if (hidden.includes(parts.slice(0, index).join('/'))) return true
  }
  return false
}

export function isDocumentationFile(node) {
  return DOCUMENT_TYPES.has(String(node.fileType ?? ''))
}

function visibleFile(base, layer, groupSelectors = []) {
  if (hiddenFor(layer, base.path)) return false
  if (layer.filters?.hideDocuments === true && isDocumentationFile(base)) return false
  if (groupSelectors.some(selector => layer.hidden.includes(selector))) return false
  return true
}

function visibleBaseFile(ctx, base, groupSelectors = []) {
  if (ctx.allowedFiles !== undefined && ctx.allowedFiles !== null && !ctx.allowedFiles.has(base.path)) {
    return false
  }
  return visibleFile(base, ctx.layer, groupSelectors)
}

function fileMatchesPaths(path, paths) {
  for (const prefix of paths) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return true
  }
  return false
}

function aggregateBaseFiles(files) {
  let loc = 0
  let bytes = 0
  let functions = 0
  let hotness = 0
  const typeCounts = {}
  for (const file of files) {
    loc += Number(file.loc) || 0
    bytes += Number(file.bytes) || 0
    functions += Number(file.functionCount ?? 0)
    hotness += Number(file.hotness ?? 0)
    const type = file.fileType ?? 'none'
    typeCounts[type] = (typeCounts[type] ?? 0) + 1
  }
  return {
    loc,
    bytes,
    functions,
    hotness,
    fileCount: files.length,
    typeCounts,
    fileType: dominantType(typeCounts),
  }
}

function aggregateViewNodes(nodes) {
  let loc = 0
  let bytes = 0
  let functions = 0
  let hotness = 0
  let fileCount = 0
  const typeCounts = {}
  for (const node of nodes) {
    loc += Number(node.loc) || 0
    bytes += Number(node.bytes) || 0
    functions += Number(node.functions) || 0
    hotness += Number(node.hotness) || 0
    fileCount += Number(node.fileCount) || 0
    for (const [type, count] of Object.entries(node.typeCounts ?? {})) {
      typeCounts[type] = (typeCounts[type] ?? 0) + count
    }
  }
  return {
    loc,
    bytes,
    functions,
    hotness,
    fileCount,
    typeCounts,
    fileType: dominantType(typeCounts),
  }
}

async function makeFileNode(ctx, base, options = {}) {
  const groupSelectors = options.groupSelectors ?? []
  if (!visibleBaseFile(ctx, base, groupSelectors)) return null
  const fileType = base.fileType
  const moduleKey = options.moduleKey ?? base.module ?? base.path.split('/')[0]
  const selectors = [
    ...ancestorsOf(base.path),
    ...groupSelectors,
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
        ...groupSelectors,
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
        clusterId: ctx.clusterId ?? null,
        loc: fn.loc,
        bytes: fn.bytes,
        functions: 1,
        hotness: Number(base.hotness ?? 0),
        fileCount: 1,
        typeCounts: {},
        line: fn.line,
        endLine: fn.endLine,
        children: [],
        base: fn,
        groupSelector: groupSelectors[groupSelectors.length - 1],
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
    clusterId: ctx.clusterId ?? null,
    loc: base.loc,
    bytes: base.bytes,
    functions: Number(base.functionCount ?? 0),
    hotness: Number(base.hotness ?? 0),
    fileCount: 1,
    typeCounts: { [fileType]: 1 },
    children,
    base,
    groupSelector: groupSelectors[groupSelectors.length - 1],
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
  let hotness = 0
  const typeCounts = {}
  const visit = node => {
    if (hiddenFor(ctx.layer, node.path)) return
    if (ctx.allowedFiles !== undefined && ctx.allowedFiles !== null && !ctx.allowedFiles.has(node.path)) return
    if (node.kind === 'file') {
      if (ctx.layer.filters?.hideDocuments === true && isDocumentationFile(node)) return
      fileCount += 1
      loc += Number(node.loc) || 0
      bytes += Number(node.bytes) || 0
      functions += Number(node.functionCount ?? 0)
      hotness += Number(node.hotness ?? 0)
      typeCounts[node.fileType] = (typeCounts[node.fileType] ?? 0) + 1
      return
    }
    for (const child of node.children) visit(child)
  }
  for (const child of base.children) visit(child)
  return {
    fileCount,
    loc,
    bytes,
    functions,
    hotness,
    typeCounts,
    fileType: dominantType(typeCounts),
  }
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
      clusterId: ctx.clusterId ?? null,
      loc: metrics.loc,
      bytes: metrics.bytes,
      functions: metrics.functions,
      hotness: metrics.hotness,
      fileCount: metrics.fileCount,
      typeCounts: metrics.typeCounts,
      children: [],
      base,
      selectors,
      collapsed: true,
      expanded: false,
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
  const metrics = aggregateViewNodes(children)
  const node = {
    id: base.id,
    selector,
    kind: 'dir',
    label: base.label,
    path: base.path,
    fileType: metrics.fileType,
    moduleKey: base.path.split('/')[0],
    clusterId: ctx.clusterId ?? null,
    loc: metrics.loc,
    bytes: metrics.bytes,
    functions: metrics.functions,
    hotness: metrics.hotness,
    fileCount: metrics.fileCount,
    typeCounts: metrics.typeCounts,
    children,
    base,
    selectors,
    collapsed: false,
    expanded: false,
  }
  applyStyle(node, ctx.layer, selectors)
  return node
}

function buildModuleColors(layer, base) {
  const colors = new Map()
  if (layer.grouping.mode === 'groups') {
    const groups = layer.grouping.groups
    const byId = new Map(groups.map(group => [group.id, group]))
    const children = new Map(groups.map(group => [group.id, []]))
    const roots = []
    for (const group of groups) {
      if (group.parent !== null && byId.has(group.parent)) children.get(group.parent).push(group)
      else roots.push(group)
    }
    const assign = (nodes, start, span) => {
      if (nodes.length === 0) return
      nodes.forEach((group, index) => {
        const nodeStart = start + span * index / nodes.length
        const nodeSpan = span / nodes.length
        const hue = nodeStart + nodeSpan / 2
        colors.set(group.id, hslToHex(hue, MODULE_PALETTE_SATURATION, MODULE_PALETTE_LIGHTNESS))
        const childNodes = children.get(group.id) ?? []
        if (childNodes.length > 0) assign(childNodes, nodeStart, nodeSpan)
      })
    }
    assign(roots, 0, 360)
    colors.set('other', OTHER_MODULE_COLOR)
  } else {
    const topLevel = base.root.children
    const count = topLevel.length
    topLevel.forEach((child, index) => {
      const key = child.path || child.label
      const hue = count > 0 ? (index + 0.5) * 360 / count : 0
      colors.set(key, hslToHex(hue, MODULE_PALETTE_SATURATION, MODULE_PALETTE_LIGHTNESS))
    })
    colors.set('other', OTHER_MODULE_COLOR)
  }
  return colors
}

function groupTree(layer) {
  const groups = layer.grouping.groups
  const byId = new Map(groups.map(group => [group.id, group]))
  const children = new Map(groups.map(group => [group.id, []]))
  const roots = []
  for (const group of groups) {
    if (group.parent !== null && byId.has(group.parent)) children.get(group.parent).push(group)
    else roots.push(group)
  }
  return { roots, children, byId }
}

function analyzeGrouped(ctx) {
  const { layer } = ctx
  const tree = groupTree(layer)
  const order = []
  const chainById = new Map()
  const hiddenById = new Map()
  const depthById = new Map()
  const visit = (group, parentChain) => {
    const chain = [...parentChain, group]
    const selectors = chain.map(entry => `group:${entry.id}`)
    hiddenById.set(group.id, selectors.some(selector => layer.hidden.includes(selector)))
    chainById.set(group.id, selectors)
    depthById.set(group.id, chain.length)
    order.push(group)
    for (const child of tree.children.get(group.id) ?? []) visit(child, chain)
  }
  for (const root of tree.roots) visit(root, [])

  const direct = new Map(order.map(group => [group.id, []]))
  const other = []
  const baseFiles = [...ctx.base.files.values()].sort((left, right) => left.path.localeCompare(right.path))
  for (const baseFile of baseFiles) {
    if (!visibleBaseFile(ctx, baseFile, [])) continue
    let best = null
    let bestDepth = -1
    for (const group of order) {
      if (group.paths.length === 0) continue
      if (!fileMatchesPaths(baseFile.path, group.paths)) continue
      const depth = depthById.get(group.id)
      if (depth > bestDepth) {
        best = group
        bestDepth = depth
      }
    }
    if (best === null) {
      other.push(baseFile)
      continue
    }
    if (hiddenById.get(best.id)) continue
    direct.get(best.id).push(baseFile)
  }

  const buildInfo = group => {
    if (hiddenById.get(group.id)) return null
    const directFiles = direct.get(group.id) ?? []
    const childInfos = []
    for (const child of tree.children.get(group.id) ?? []) {
      const info = buildInfo(child)
      if (info !== null) childInfos.push(info)
    }
    const allFiles = [...directFiles]
    for (const child of childInfos) allFiles.push(...child.allFiles)
    if (allFiles.length === 0) return null
    const info = {
      group,
      directFiles,
      childInfos,
      allFiles,
      metrics: aggregateBaseFiles(allFiles),
      leafModule: (tree.children.get(group.id) ?? []).length === 0,
      other: false,
    }
    return info
  }

  const roots = []
  for (const root of tree.roots) {
    const info = buildInfo(root)
    if (info !== null) roots.push(info)
  }

  let otherInfo = null
  if (other.length > 0 && !layer.hidden.includes('group:other')) {
    otherInfo = {
      group: { id: 'other', label: 'Other', paths: [], parent: null },
      directFiles: other,
      childInfos: [],
      allFiles: other,
      metrics: aggregateBaseFiles(other),
      leafModule: true,
      other: true,
    }
  }

  const leafInfos = []
  const collectLeaves = info => {
    if (info.leafModule) leafInfos.push(info)
    for (const child of info.childInfos) collectLeaves(child)
  }
  for (const root of roots) collectLeaves(root)
  if (otherInfo !== null) leafInfos.push(otherInfo)

  const rawValues = leafInfos.map(info => ({
    info,
    raw: Math.sqrt(Math.max(0, info.metrics.loc) * Math.max(1, info.metrics.fileCount)),
  }))
  for (const entry of rawValues) {
    entry.info.moduleAreaRaw = entry.raw
    entry.info.moduleArea = entry.raw
  }

  const computeArea = info => {
    if (info.leafModule) return info.moduleArea ?? 1
    let total = 0
    for (const child of info.childInfos) total += computeArea(child)
    for (const file of info.directFiles) {
      total += Math.sqrt(Math.max(0, Number(file.loc) || 0))
    }
    info.moduleArea = total
    return total
  }
  for (const root of roots) computeArea(root)
  if (otherInfo !== null && otherInfo.moduleArea === undefined) otherInfo.moduleArea = 1

  const mergeFallback = (target, next) => {
    if (next.score !== undefined) target.score = Math.max(target.score ?? 0, next.score)
    if (next.importance !== undefined) target.importance = Math.max(target.importance ?? 0, next.importance)
    if (next.mark !== undefined && (
      target.mark === undefined || MARK_PRIORITY[next.mark] > MARK_PRIORITY[target.mark]
    )) {
      target.mark = next.mark
    }
    return target
  }
  const computeFallback = info => {
    const result = { score: undefined, importance: undefined, mark: undefined }
    const applySelectors = selectors => {
      const context = contextFor(layer, selectors)
      mergeFallback(result, {
        score: context.score,
        importance: context.importance,
        mark: context.markKind,
      })
    }
    if (info.leafModule) {
      const chain = info.other ? ['group:other'] : (chainById.get(info.group.id) ?? [])
      applySelectors(chain)
      for (const file of info.directFiles) {
        applySelectors([...ancestorsOf(file.path), ...chain, file.path])
      }
    } else {
      for (const child of info.childInfos) mergeFallback(result, computeFallback(child))
      for (const file of info.directFiles) {
        applySelectors([...ancestorsOf(file.path), ...(chainById.get(info.group.id) ?? []), file.path])
      }
    }
    info.scoreFallback = result.score
    info.importanceFallback = result.importance
    info.markFallback = result.mark
    return result
  }
  for (const root of roots) computeFallback(root)
  if (otherInfo !== null) computeFallback(otherInfo)

  return { tree, roots, otherInfo, chainById }
}

async function buildGroupNode(ctx, info, ancestorSelectors) {
  const { layer } = ctx
  const group = info.group
  const selector = `group:${group.id}`
  const selectors = [...ancestorSelectors, selector]
  const collapsed = layer.collapsed.includes(selector)
  const children = []
  if (!collapsed) {
    for (const childInfo of info.childInfos) {
      const node = await buildGroupNode(ctx, childInfo, selectors)
      if (node !== null) children.push(node)
    }
    if (info.leafModule) {
      for (const file of info.directFiles) {
        const node = await makeFileNode(ctx, file, { groupSelectors: selectors, moduleKey: group.id })
        if (node !== null) children.push(node)
      }
    }
  }
  const metrics = info.metrics
  const node = {
    id: `group:${group.id}`,
    selector,
    kind: 'group',
    label: group.label,
    path: '',
    fileType: metrics.fileType,
    moduleKey: group.id,
    clusterId: ctx.clusterId ?? null,
    loc: metrics.loc,
    bytes: metrics.bytes,
    functions: metrics.functions,
    hotness: metrics.hotness,
    fileCount: metrics.fileCount,
    typeCounts: metrics.typeCounts,
    children,
    groupId: group.id,
    group,
    other: info.other === true,
    selectors,
    collapsed,
    expanded: false,
    isModuleLeaf: info.leafModule,
    hasModuleChildren: info.childInfos.length > 0,
    moduleArea: info.moduleArea,
    moduleAreaRaw: info.moduleAreaRaw,
  }
  applyStyle(node, layer, selectors)
  if (!node.scoreDefined && !node.emphasis && info.scoreFallback !== undefined) {
    node.score = info.scoreFallback
  }
  if (!node.importanceDefined && info.importanceFallback !== undefined) {
    node.importance = info.importanceFallback
  }
  if (node.markKind === null && info.markFallback !== undefined) {
    node.markKind = info.markFallback
    node.markColor = markColorFor(layer, node.markKind)
  }
  return node
}

async function buildGroupedRoot(ctx) {
  const analysis = analyzeGrouped(ctx)
  const children = []
  for (const root of analysis.roots) {
    const node = await buildGroupNode(ctx, root, [])
    if (node !== null) children.push(node)
  }
  if (analysis.otherInfo !== null) {
    const node = await buildGroupNode(ctx, analysis.otherInfo, [])
    if (node !== null) children.push(node)
  }
  return children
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

function chooseCluster(parts, files) {
  let best = parts[0] ?? null
  let bestScore = Number.NEGATIVE_INFINITY
  for (const part of parts) {
    let score = 0
    for (const file of files) {
      let bestPrefix = 0
      for (const prefix of part.paths) {
        if (fileMatchesPaths(file.path, [prefix])) bestPrefix = Math.max(bestPrefix, prefix.length)
      }
      if (bestPrefix > 0) score += 1000 + bestPrefix
    }
    if (score > bestScore) {
      best = part
      bestScore = score
    }
  }
  return best
}

/**
 * Cluster parts are visual partitions. Assign complete leaf modules to one
 * part so that a module never appears in two cluster platforms. Directory
 * mode has file-level leaves, so files are assigned individually there.
 * Hidden/document filters intentionally do not move a module between parts.
 */
function clusterFileAssignment(ctx, parts) {
  const assignment = new Map(parts.map(part => [part.id, new Set()]))
  if (parts.length === 0) return assignment
  if (ctx.layer.grouping.mode === 'groups') {
    const unblurredLayer = {
      ...ctx.layer,
      hidden: [],
      filters: { ...(ctx.layer.filters ?? {}), hideDocuments: false },
    }
    const analysis = analyzeGrouped({ ...ctx, layer: unblurredLayer, allowedFiles: null })
    const leafInfos = []
    const collect = info => {
      if (info.leafModule) leafInfos.push(info)
      for (const child of info.childInfos) collect(child)
    }
    for (const root of analysis.roots) collect(root)
    if (analysis.otherInfo !== null) collect(analysis.otherInfo)
    for (const info of leafInfos) {
      if (info.allFiles.length === 0) continue
      const part = chooseCluster(parts, info.allFiles)
      if (part === null) continue
      for (const file of info.allFiles) assignment.get(part.id).add(file.path)
    }
  } else {
    for (const file of ctx.base.files.values()) {
      const part = chooseCluster(parts, [file])
      if (part === null) continue
      assignment.get(part.id).add(file.path)
    }
  }
  return assignment
}

async function buildClusterRoot(ctx) {
  const clustering = ctx.layer.clustering
  if (clustering?.enabled !== true || clustering.parts.length === 0) return null
  const parts = clustering.active === null
    ? clustering.parts
    : clustering.parts.filter(part => part.id === clustering.active)
  const assignment = clusterFileAssignment(ctx, clustering.parts)
  const nodes = []
  for (const [partIndex, part] of parts.entries()) {
    const allowedFiles = assignment.get(part.id) ?? new Set()
    if (allowedFiles.size === 0) continue
    const childCtx = { ...ctx, allowedFiles, clusterId: part.id }
    const children = ctx.layer.grouping.mode === 'groups'
      ? await buildGroupedRoot(childCtx)
      : await buildDirectoryRoot(childCtx)
    if (children.length === 0) continue
    const metrics = aggregateViewNodes(children)
    const node = {
      id: `cluster:${part.id}`,
      selector: `cluster:${part.id}`,
      kind: 'cluster',
      label: part.label,
      path: '',
      fileType: metrics.fileType,
      moduleKey: '',
      loc: metrics.loc,
      bytes: metrics.bytes,
      functions: metrics.functions,
      hotness: metrics.hotness,
      fileCount: metrics.fileCount,
      typeCounts: metrics.typeCounts,
      children,
      clusterId: part.id,
      cluster: part,
      selectors: [],
      collapsed: false,
      expanded: false,
      isModuleLeaf: false,
      other: false,
    }
    applyStyle(node, ctx.layer, [])
    const originalIndex = clustering.parts.findIndex(entry => entry.id === part.id)
    node.ownColor = CLUSTER_PLATFORM_COLORS[
      (originalIndex >= 0 ? originalIndex : partIndex) % CLUSTER_PLATFORM_COLORS.length
    ]
    nodes.push(node)
  }
  return nodes
}

function sortValue(node, sort) {
  if (sort === 'name') return String(node.label ?? node.selector ?? '').toLowerCase()
  if (sort === 'score') return Number(node.score ?? 0)
  if (sort === 'importance') return Number(node.importance ?? 0)
  if (sort === 'hotness') return Number(node.hotness ?? 0)
  if (sort === 'moduleSize') return Math.sqrt(Math.max(0, Number(node.loc) || 0) * Math.max(1, Number(node.fileCount) || 1))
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
  if (metric === 'importance') return Number(node.importance ?? 0)
  if (metric === 'hotness') return Number(node.hotness ?? 0)
  if (metric === 'moduleSize') {
    return Math.sqrt(Math.max(0, Number(node.loc) || 0) * Math.max(1, Number(node.fileCount) || 1))
  }
  if (metric === 'bytes') return Number(node.bytes ?? 0)
  if (metric === 'loc') return Number(node.loc ?? 0)
  if (metric === 'functions') return Number(node.functions ?? 0)
  return 0
}

function baseColor(node, mapping, ranges, moduleColors) {
  if (node.colorOverride) return node.colorOverride
  const color = mapping.color
  if (color === 'fileType') return colorForType(node.fileType)
  if (color === 'module') return moduleColors.get(node.moduleKey) ?? colorForModule(node.moduleKey)
  if (color === 'score') return colorFromStops(gradientStops('score'), Number(node.score ?? 0))
  if (color === 'importance') return colorFromStops(gradientStops('importance'), Number(node.importance ?? 0))
  if (color === 'hotness') {
    const range = ranges.hotness ?? { min: 0, max: 1 }
    const span = range.max - range.min
    const amount = span <= 0 ? (Number(node.hotness) > 0 ? 1 : 0) : (Number(node.hotness) - range.min) / span
    return colorFromStops(gradientStops('hotness'), amount)
  }
  const value = color === 'bytes' ? node.bytes : node.loc
  const range = ranges[color] ?? { min: 0, max: 1 }
  const span = range.max - range.min
  const amount = span <= 0 ? 0.5 : (Number(value) - range.min) / span
  return colorFromStops(gradientStops(color), amount)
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

function finalize(root, layer, moduleColors) {
  const leaves = leafNodes(root)
  const ranges = {
    loc: minMax(leaves.map(node => metricValue(node, 'loc'))),
    bytes: minMax(leaves.map(node => metricValue(node, 'bytes'))),
    hotness: minMax(leaves.map(node => metricValue(node, 'hotness'))),
  }
  const moduleAreaMode = layer.mapping.area === 'moduleSize' && layer.grouping.mode === 'groups'

  const walk = node => {
    for (const child of node.children) walk(child)
    if (node.kind === 'root') return
    const hasChildren = node.children.length > 0
    if (!hasChildren) {
      node.isLeaf = true
      if (node.kind === 'group' && moduleAreaMode && node.moduleArea !== undefined) {
        node.area = Math.max(0, Number(node.moduleArea) || 0)
      } else {
        node.area = Math.max(0, metricValue(node, layer.mapping.area))
      }
      node.height = Math.max(0, metricValue(node, layer.mapping.height))
      node.color = baseColor(node, layer.mapping, ranges, moduleColors)
      return
    }
    if (node.kind === 'file') {
      node.area = Math.max(0, metricValue(node, layer.mapping.area))
      node.height = 0
      return
    }
    if (node.kind === 'group' && moduleAreaMode && node.moduleArea !== undefined) {
      node.area = Math.max(0, Number(node.moduleArea) || 0)
      node.height = 0
      return
    }
    node.area = node.children.reduce((sum, child) => sum + (child.area ?? 0), 0)
    node.height = 0
  }
  for (const child of root.children) walk(child)

  const stats = {
    visibleFiles: 0,
    visibleFunctions: 0,
    visibleLoc: 0,
    visibleBytes: 0,
    leaves: leaves.length,
  }
  const countStats = node => {
    for (const child of node.children) countStats(child)
    if (node.kind === 'file') {
      stats.visibleFiles += 1
      stats.visibleLoc += Number(node.loc ?? 0)
      stats.visibleBytes += Number(node.bytes ?? 0)
      stats.visibleFunctions += Number(node.functions ?? 0)
    } else if (node.kind === 'group' || node.kind === 'dir' || node.kind === 'cluster') {
      if (node.children.length === 0) {
        stats.visibleFiles += Number(node.fileCount ?? 0)
        stats.visibleLoc += Number(node.loc ?? 0)
        stats.visibleBytes += Number(node.bytes ?? 0)
        stats.visibleFunctions += Number(node.functions ?? 0)
      }
    }
  }
  for (const child of root.children) countStats(child)
  return { ranges, stats }
}

function clampModuleAreas(rootChildren) {
  const leaves = []
  const collect = node => {
    if (node.kind === 'group' && node.isModuleLeaf && node.moduleAreaRaw !== undefined) leaves.push(node)
    for (const child of node.children) collect(child)
  }
  for (const root of rootChildren) collect(root)
  const maxRaw = leaves.reduce((maximum, node) => Math.max(maximum, Number(node.moduleAreaRaw) || 0), 0)
  const floor = maxRaw > 0 ? maxRaw / MAX_MODULE_AREA_RATIO : 1
  for (const node of leaves) {
    node.moduleArea = maxRaw > 0 ? Math.max(Number(node.moduleAreaRaw) || 0, floor) : 1
  }
  const recompute = node => {
    for (const child of node.children) recompute(child)
    if (node.kind === 'group' && !node.isModuleLeaf && node.children.length > 0) {
      node.moduleArea = node.children.reduce((sum, child) => sum + (Number(child.moduleArea) || 0), 0)
    }
  }
  for (const root of rootChildren) recompute(root)
}

function legendFor(layer, leaves, moduleColors) {
  const color = layer.mapping.color
  if (color === 'fileType') {
    const counts = new Map()
    for (const leaf of leaves) counts.set(leaf.fileType, (counts.get(leaf.fileType) ?? 0) + 1)
    const sorted = [...counts.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    return {
      kind: 'fileType',
      entries: sorted.slice(0, 8).map(([type, count]) => ({ key: type, label: type, color: colorForType(type), count })),
      total: sorted.length,
    }
  }
  if (color === 'module') {
    const counts = new Map()
    for (const leaf of leaves) counts.set(leaf.moduleKey, (counts.get(leaf.moduleKey) ?? 0) + 1)
    const sorted = [...counts.entries()]
      .sort((left, right) => right[1] - left[1] || String(left[0]).localeCompare(String(right[0])))
    const labelFor = key => {
      if (key === 'other') return 'Other'
      if (layer.grouping.mode === 'groups') {
        return layer.grouping.groups.find(group => group.id === key)?.label ?? key
      }
      return String(key)
    }
    return {
      kind: 'module',
      entries: sorted.slice(0, 8).map(([key, count]) => ({
        key,
        label: labelFor(key),
        color: moduleColors.get(key) ?? colorForModule(key),
        count,
      })),
      total: sorted.length,
    }
  }
  const stops = gradientStops(color)
  const isScore = color === 'score'
  const isImportance = color === 'importance'
  const values = leaves.map(leaf => {
    if (isScore) return Number(leaf.score ?? 0)
    if (isImportance) return Number(leaf.importance ?? 0)
    return metricValue(leaf, color)
  })
  const range = isScore || isImportance ? { min: 0, max: 1 } : minMax(values)
  return {
    kind: 'metric',
    metric: color,
    low: stops[0],
    high: stops[stops.length - 1],
    stops,
    min: range.min,
    max: range.max,
  }
}

function hiddenItemsFor(layer, base) {
  return layer.hidden.map(selector => {
    if (selector.startsWith('group:')) {
      const id = selector.slice(6)
      const group = layer.grouping.groups.find(entry => entry.id === id)
      if (id === 'other') return { selector, label: 'Other', kind: 'group', resolved: true }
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
  const ctx = {
    base,
    layer,
    cwd,
    allowedFiles: null,
    moduleColors: buildModuleColors(layer, base),
  }
  await preloadFunctionCounts(ctx, layer)
  const clusterNodes = await buildClusterRoot(ctx)
  let rootChildren
  if (clusterNodes !== null && clusterNodes.length > 0) {
    rootChildren = clusterNodes
  } else if (layer.grouping.mode === 'groups') {
    rootChildren = await buildGroupedRoot(ctx)
  } else {
    rootChildren = await buildDirectoryRoot(ctx)
  }
  if (layer.grouping.mode === 'groups' && layer.mapping.area === 'moduleSize') {
    clampModuleAreas(rootChildren)
  }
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
    functions: base.root.functions,
    hotness: base.root.hotness,
    fileCount: base.root.fileCount,
    typeCounts: base.root.typeCounts,
    children: rootChildren,
    base: base.root,
    selectors: [],
    collapsed: false,
    expanded: false,
  }
  sortTree(root, layer)
  const { ranges, stats } = finalize(root, layer, ctx.moduleColors)
  const leaves = leafNodes(root)
  return {
    tree: root,
    legend: legendFor(layer, leaves, ctx.moduleColors),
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
