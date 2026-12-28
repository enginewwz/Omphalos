import { cleanPath, isRecord } from './util.js'

const MAX_LEAF_MODULES = 16
const MAX_CLUSTERS = 4
const SUMMARY_DIRECTORY_LIMIT = 260
const SUMMARY_FILE_LIMIT = 160

function clamp01(value, fallback = 0.5) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(0, Math.min(1, number))
}

function fileMatchesPaths(path, paths) {
  for (const prefix of paths) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return true
  }
  return false
}

function sharedPrefixSegments(left, right) {
  const a = String(left).split('/')
  const b = String(right).split('/')
  let count = 0
  while (count < a.length && count < b.length && a[count] === b[count]) count += 1
  return count
}

function ownerSimilarity(owner, other) {
  let score = 0
  for (const path of other.paths) {
    let best = 0
    for (const prefix of owner.paths) best = Math.max(best, sharedPrefixSegments(path, prefix))
    score += best
  }
  return score
}

function bestOwnerForPath(owners, path) {
  let best = owners[0] ?? null
  let bestScore = Number.NEGATIVE_INFINITY
  for (const owner of owners) {
    let score = 0
    for (const prefix of owner.paths) {
      if (path === prefix || path.startsWith(`${prefix}/`)) score = Math.max(score, 10_000 + prefix.length)
      else score = Math.max(score, sharedPrefixSegments(path, prefix) * 10 + prefix.length / 1000)
    }
    if (score > bestScore) {
      best = owner
      bestScore = score
    }
  }
  return best
}

/**
 * Make sure every readable file is covered by one of the owners. Files that
 * are not matched by any existing prefix are attached to the most similar
 * owner, using a directory prefix when that directory contains no files
 * already assigned to another owner.
 */
function coverUnassigned(owners, base) {
  if (owners.length === 0) return
  const assigned = new Set()
  for (const file of base.files.values()) {
    if (owners.some(owner => fileMatchesPaths(file.path, owner.paths))) assigned.add(file.path)
  }
  if (assigned.size >= base.files.size) return
  const assignedDirs = new Set()
  for (const path of assigned) {
    const parts = path.split('/')
    for (let index = 1; index < parts.length; index += 1) {
      assignedDirs.add(parts.slice(0, index).join('/'))
    }
  }
  const targets = new Map()
  for (const file of base.files.values()) {
    if (assigned.has(file.path)) continue
    const parts = file.path.split('/')
    let target = file.path
    for (let index = 1; index < parts.length; index += 1) {
      const dir = parts.slice(0, index).join('/')
      if (!assignedDirs.has(dir) && base.byPath.has(dir)) {
        target = dir
        break
      }
    }
    if (!targets.has(target)) targets.set(target, [])
    targets.get(target).push(file)
  }
  for (const target of targets.keys()) {
    const owner = bestOwnerForPath(owners, target)
    if (owner !== null && !owner.paths.includes(target)) owner.paths.push(target)
  }
}

function uniqueId(raw, fallback, used, label) {
  let id = typeof raw === 'string' && raw.trim() !== ''
    ? raw.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
    : ''
  if (id === '') id = fallback
  if (id === 'other') id = `${id}-module`
  let unique = id
  let suffix = 2
  while (used.has(unique)) {
    unique = `${id}-${suffix}`
    suffix += 1
  }
  if (unique === 'other') unique = `${label}-${suffix}`
  used.add(unique)
  return unique
}

function flattenModuleItems(items, parentId, output = []) {
  if (!Array.isArray(items)) return output
  for (const item of items) {
    if (!isRecord(item)) continue
    const nested = Array.isArray(item.groups)
      ? item.groups
      : Array.isArray(item.children)
        ? item.children
        : []
    const id = typeof item.id === 'string' && item.id.trim() !== '' ? item.id : `m${output.length + 1}`
    output.push({
      id,
      label: item.label,
      parent: parentId ?? item.parent ?? null,
      paths: item.paths ?? (typeof item.path === 'string' ? [item.path] : []),
      importance: item.importance ?? item.score,
    })
    if (nested.length > 0) flattenModuleItems(nested, id, output)
  }
  return output
}

function cleanupModules(modules) {
  let changed = true
  while (changed) {
    changed = false
    const ids = new Set(modules.map(module => module.id))
    for (const module of modules) {
      if (module.parent !== null && !ids.has(module.parent)) {
        module.parent = null
        changed = true
      }
    }
    const childCount = new Map(modules.map(module => [module.id, 0]))
    for (const module of modules) {
      if (module.parent !== null && childCount.has(module.parent)) {
        childCount.set(module.parent, childCount.get(module.parent) + 1)
      }
    }
    for (const module of modules) {
      if ((childCount.get(module.id) ?? 0) > 0 && module.paths.length > 0) {
        module.paths = []
        changed = true
      }
    }
    const filtered = modules.filter(module => (childCount.get(module.id) ?? 0) > 0 || module.paths.length > 0)
    if (filtered.length !== modules.length) {
      modules.splice(0, modules.length, ...filtered)
      changed = true
    }
  }
  return modules
}

function breakCycles(modules) {
  const byId = new Map(modules.map(module => [module.id, module]))
  for (const module of modules) {
    let current = module
    const seen = new Set()
    while (current.parent !== null) {
      if (seen.has(current.id)) {
        module.parent = null
        break
      }
      seen.add(current.id)
      const parent = byId.get(current.parent)
      if (parent === undefined) {
        current.parent = null
        break
      }
      current = parent
    }
  }
}

function sanitizeModules(rawItems, base) {
  const flat = flattenModuleItems(rawItems, null)
  const used = new Set()
  const rawIdMap = new Map()
  const modules = []
  for (const [index, item] of flat.entries()) {
    const rawId = typeof item.id === 'string' ? item.id.trim() : ''
    const id = uniqueId(item.id, `m${index + 1}`, used, 'module')
    if (rawId !== '' && !rawIdMap.has(rawId)) rawIdMap.set(rawId, id)
    const label = typeof item.label === 'string' && item.label.trim() !== ''
      ? item.label.trim().slice(0, 80)
      : `Module ${index + 1}`
    const paths = Array.isArray(item.paths)
      ? [...new Set(item.paths
        .filter(path => typeof path === 'string')
        .map(path => cleanPath(path))
        .filter(path => path !== '' && base.byPath.has(path)))]
      : []
    modules.push({
      id,
      label,
      parent: null,
      paths,
      importance: clamp01(item.importance, 0.5),
      _rawParent: item.parent,
    })
  }
  for (const module of modules) {
    if (module._rawParent === null || module._rawParent === undefined || module._rawParent === '') {
      module.parent = null
    } else {
      module.parent = rawIdMap.get(String(module._rawParent).trim()) ?? null
      if (module.parent === module.id) module.parent = null
    }
  }
  for (const module of modules) delete module._rawParent
  cleanupModules(modules)
  breakCycles(modules)
  cleanupModules(modules)
  if (modules.length === 0) {
    const paths = base.root.children.map(child => child.path).filter(path => base.byPath.has(path))
    if (paths.length === 0) throw new Error('the repository has no readable files to organize')
    modules.push({ id: 'project', label: 'Project', parent: null, paths, importance: 0.5 })
  }

  const leavesOf = () => {
    const parents = new Set(modules.filter(module => module.parent !== null).map(module => module.parent))
    return modules.filter(module => !parents.has(module.id))
  }
  let leaves = leavesOf()
  while (leaves.length > MAX_LEAF_MODULES) {
    const extra = leaves[leaves.length - 1]
    const candidates = leaves.slice(0, MAX_LEAF_MODULES).filter(module => module.id !== extra.id)
    let target = candidates[0] ?? leaves[0]
    let bestScore = Number.NEGATIVE_INFINITY
    for (const candidate of candidates) {
      const score = ownerSimilarity(candidate, extra)
      if (score > bestScore) {
        target = candidate
        bestScore = score
      }
    }
    if (extra.importance > target.importance) target.importance = extra.importance
    for (const path of extra.paths) {
      if (!target.paths.includes(path)) target.paths.push(path)
    }
    const index = modules.indexOf(extra)
    if (index !== -1) modules.splice(index, 1)
    cleanupModules(modules)
    leaves = leavesOf()
  }

  coverUnassigned(leavesOf(), base)
  cleanupModules(modules)
  leaves = leavesOf()
  if (leaves.length > MAX_LEAF_MODULES) {
    throw new Error('the model returned too many leaf modules')
  }
  return modules.map(module => ({
    id: module.id,
    label: module.label,
    parent: module.parent,
    paths: module.paths,
    importance: clamp01(module.importance, 0.5),
  }))
}

function sanitizeClusters(rawItems, base) {
  const used = new Set()
  const parts = []
  if (Array.isArray(rawItems)) {
    for (const [index, item] of rawItems.entries()) {
      if (!isRecord(item)) continue
      const rawPaths = Array.isArray(item.paths)
        ? item.paths
        : typeof item.path === 'string'
          ? [item.path]
          : []
      const paths = [...new Set(rawPaths
        .filter(path => typeof path === 'string')
        .map(path => cleanPath(path))
        .filter(path => path !== '' && base.byPath.has(path)))]
      if (paths.length === 0) continue
      parts.push({
        id: uniqueId(item.id, `c${index + 1}`, used, 'cluster'),
        label: typeof item.label === 'string' && item.label.trim() !== ''
          ? item.label.trim().slice(0, 80)
          : `Cluster ${index + 1}`,
        paths,
      })
    }
  }
  while (parts.length > MAX_CLUSTERS) {
    const extra = parts[parts.length - 1]
    const candidates = parts.slice(0, MAX_CLUSTERS).filter(part => part.id !== extra.id)
    let target = candidates[0] ?? parts[0]
    let bestScore = Number.NEGATIVE_INFINITY
    for (const candidate of candidates) {
      const score = ownerSimilarity(candidate, extra)
      if (score > bestScore) {
        target = candidate
        bestScore = score
      }
    }
    for (const path of extra.paths) {
      if (!target.paths.includes(path)) target.paths.push(path)
    }
    const index = parts.indexOf(extra)
    if (index !== -1) parts.splice(index, 1)
  }
  if (parts.length > 0) coverUnassigned(parts, base)
  return parts
}

export function sanitizeOrganizationData(raw, base) {
  if (!isRecord(raw)) throw new Error('the model did not return a JSON object')
  const rawModules = Array.isArray(raw.modules)
    ? raw.modules
    : Array.isArray(raw.groups)
      ? raw.groups
      : []
  const modules = sanitizeModules(rawModules, base)
  const clusters = sanitizeClusters(Array.isArray(raw.clusters) ? raw.clusters : [], base)
  return { modules, clusters }
}

function typeSummary(typeCounts) {
  const entries = Object.entries(typeCounts ?? {})
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 4)
  return entries.length > 0 ? entries.map(([type, count]) => `${type} ${count}`).join(', ') : 'unknown'
}

export function buildRepositorySummary(base) {
  const lines = []
  lines.push(`Repository: ${base.root.label}`)
  lines.push(`Files: ${base.stats.files}, directories: ${base.stats.directories}, lines of code: ${base.stats.loc}`)
  if (base.git?.available === true) {
    lines.push(`Git: the most recent ${base.git.window} commits are available as churn data (hotness).`)
  } else {
    lines.push('Git: churn data is unavailable.')
  }
  lines.push('', 'Top-level entries:')
  const topLevel = [...base.root.children].sort((left, right) => (right.fileCount ?? 1) - (left.fileCount ?? 1) || left.path.localeCompare(right.path))
  for (const child of topLevel.slice(0, 60)) {
    const kind = child.kind === 'dir' ? 'directory' : 'file'
    lines.push(`- ${child.path} (${kind}) — ${child.fileCount ?? 1} files, ${child.loc} LoC, types: ${typeSummary(child.typeCounts)}`)
  }
  lines.push('', 'Directories (path — files, LoC, file types, churn):')
  const directories = [...base.directories.values()]
    .filter(directory => directory.path !== '')
    .sort((left, right) => left.path.localeCompare(right.path))
  for (const directory of directories.slice(0, SUMMARY_DIRECTORY_LIMIT)) {
    lines.push(`- ${directory.path} — ${directory.fileCount} files, ${directory.loc} LoC, types: ${typeSummary(directory.typeCounts)}, churn: ${directory.hotness ?? 0}`)
  }
  if (directories.length > SUMMARY_DIRECTORY_LIMIT) {
    lines.push(`- … and ${directories.length - SUMMARY_DIRECTORY_LIMIT} more directories`)
  }
  lines.push('', 'Notable files (path — LoC, type, churn):')
  const files = [...base.files.values()].sort((left, right) => {
    const churn = (Number(right.hotness) || 0) - (Number(left.hotness) || 0)
    if (churn !== 0) return churn
    return (Number(right.loc) || 0) - (Number(left.loc) || 0)
  })
  for (const file of files.slice(0, SUMMARY_FILE_LIMIT)) {
    lines.push(`- ${file.path} — ${file.loc} LoC, ${file.fileType}, churn: ${file.hotness ?? 0}`)
  }
  if (files.length > SUMMARY_FILE_LIMIT) {
    lines.push(`- … and ${files.length - SUMMARY_FILE_LIMIT} more files`)
  }
  lines.push('', 'The list may be abbreviated. Every file still must be covered by a module path; directory prefixes cover all files beneath them.')
  return lines.join('\n')
}

export function buildOrganizationPrompt({ base }) {
  const system = [
    'You are organizing a code repository into a hierarchical module map for a 2.5D code map.',
    'Return only one JSON object and no Markdown fences or commentary.',
    'Schema: {"modules":[{"id":"string","label":"string","parent":null|"id","paths":["repo-relative path prefix"],"importance":0.0}],"clusters":[{"id":"string","label":"string","paths":["repo-relative path prefix"]}]}.',
    'modules is a flat list. A parent references another module id. A module that no other module references as a parent is a leaf module; parent modules must not list paths. Modules with high relatedness should share a parent module.',
    'Create at most 16 leaf modules. Parent modules do not count toward that limit. For a small project fewer modules are fine; for a large project prefer roughly 8-16 leaf modules.',
    'Every repository file must be covered by some leaf module path. Paths are existing repository-relative file paths or directory prefixes; directory prefixes cover everything beneath them. Do not use globs, wildcards, or invented paths.',
    'Set importance from 0 to 1 for every module, reflecting architectural importance, centrality, user-facing criticality, and recent churn rather than size alone. 0.5 is average. Parent modules should also receive an importance value.',
    'clusters defines at most 4 independent parts of the project, for example implementation, tests, documentation, and tooling or configuration. Clusters use path prefixes, cover the whole repository, should be disjoint, and are independent of the module hierarchy. In the map, each file is assigned to one cluster by its longest matching path prefix; a leaf module may appear in multiple clusters when its files span them. Keep cluster boundaries aligned with meaningful file groups. Do not create a module or cluster named "other".',
    'Use concise labels in English or the language of the project. Use short ASCII ids. Do not invent files or requirements.',
    'Output only the JSON object.',
  ].join(' ')
  return { system, user: buildRepositorySummary(base) }
}

function parseJsonObject(text) {
  const trimmed = String(text ?? '').trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  const body = fenced ? fenced[1] : trimmed
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end === -1 || end < start) throw new Error('the model did not return a JSON object')
  try {
    return JSON.parse(body.slice(start, end + 1))
  } catch {
    throw new Error('the model returned invalid JSON for the organization')
  }
}

export async function generateOrganization({
  sessionId,
  base,
  selection,
  stream,
  logger = console,
}) {
  if (typeof stream !== 'function') throw new Error('organization generation is unavailable')
  if (!selection || typeof selection.provider !== 'string' || typeof selection.model !== 'string') {
    throw new Error('the session model is unavailable')
  }
  const prompt = buildOrganizationPrompt({ base })
  let text = ''
  let finishReason = null
  for await (const chunk of stream({
    provider: selection.provider,
    model: selection.model,
    ...(typeof selection.reasoningEffort === 'string' ? { reasoningEffort: selection.reasoningEffort } : {}),
    system: prompt.system,
    messages: [{
      role: 'user',
      content: [{ type: 'text', text: prompt.user }],
    }],
    maxTokens: 16000,
    temperature: 0.2,
    purpose: 'vibe-map-organization',
  })) {
    if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
    if (chunk?.type === 'finish') {
      finishReason = chunk.reason?.kind ?? null
      if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') {
        throw new Error(chunk.reason?.failure?.message || 'the model did not finish the organization')
      }
    }
  }
  if (text.trim() === '') {
    logger.warn?.(
      'vibe-map: organization model returned no text for %s (finish: %s)',
      sessionId,
      finishReason ?? 'unknown',
    )
    if (finishReason === 'max-tokens') {
      throw new Error('the model hit the output token limit before returning the organization')
    }
    throw new Error('the model returned an empty organization')
  }
  const raw = parseJsonObject(text)
  const data = sanitizeOrganizationData(raw, base)
  logger.info?.(
    'vibe-map: generated organization for %s (%d modules, %d clusters)',
    sessionId,
    data.modules.length,
    data.clusters.length,
  )
  return data
}

export function organizationLayerPatch(data, base) {
  const parents = new Set(data.modules.filter(module => module.parent !== null).map(module => module.parent))
  const leafSelectors = data.modules
    .filter(module => !parents.has(module.id))
    .map(module => `group:${module.id}`)
  return {
    mapping: {
      area: 'moduleSize',
      height: 'importance',
      color: base.git?.available === true ? 'hotness' : 'module',
    },
    sort: 'loc',
    sortDir: 'desc',
    grouping: {
      mode: 'groups',
      groups: data.modules.map(module => ({
        id: module.id,
        label: module.label,
        parent: module.parent,
        paths: module.paths,
      })),
    },
    granularity: 'file',
    viewLevel: 'module',
    importance: data.modules.map(module => ({
      path: `group:${module.id}`,
      score: module.importance,
    })),
    clustering: {
      enabled: false,
      active: null,
      parts: data.clusters,
    },
    collapse: leafSelectors,
  }
}
