import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanRepository } from '../plugin/host/scan.js'
import { buildView } from '../plugin/host/view.js'
import {
  applyPatch, defaultState, normalizeState, restoreArchive, saveArchive, toggleLayerPalette,
} from '../plugin/host/state.js'
import { generateOrganization, organizationLayerPatch, sanitizeOrganizationData } from '../plugin/host/organize.js'
import { MapService } from '../plugin/host/service.js'
import { isChildPath } from '../plugin/host/util.js'

const cwd = process.cwd()
const base = await scanRepository(cwd)
assert.ok(base.files.size > 0, 'scan should find files')
assert.equal(base.git?.window, 50)
assert.equal(isChildPath('D:\\UCAS\\人机交互', 'D:\\UCAS\\人机交互\\vibe-map\\plugin\\index.js'), true, 'Windows child paths should normalize separators')
assert.equal(isChildPath('D:\\UCAS\\人机交互', 'D:\\UCAS\\人机交互-other\\file.txt'), false, 'Windows sibling paths must not be treated as children')
console.log(`scan ok: ${base.files.size} files, git available=${base.git?.available}, hotness files=${[...base.files.values()].filter(f => f.hotness > 0).length}`)

let gitInstalled = false
try {
  execFileSync('git', ['--version'], { stdio: 'ignore' })
  gitInstalled = true
} catch {}
if (gitInstalled) {
  const repoDir = await mkdtemp(join(tmpdir(), 'vibemap-git-'))
  try {
    execFileSync('git', ['init', '-q'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.email', 'vibemap@example.invalid'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.name', 'Vibe Map'], { cwd: repoDir, stdio: 'ignore' })
    await writeFile(join(repoDir, '中文 文件.txt'), 'hello\n', 'utf8')
    await writeFile(join(repoDir, 'plain.txt'), 'hello\n', 'utf8')
    execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: repoDir, stdio: 'ignore' })
    const gitBase = await scanRepository(repoDir)
    assert.equal(gitBase.git.available, true, 'temporary repository should expose git hotness')
    assert.equal(gitBase.files.get('中文 文件.txt')?.hotness, 1, 'non-ASCII paths must still receive hotness')
    assert.equal(gitBase.files.get('plain.txt')?.hotness, 1, 'ASCII paths must keep working')
    console.log('git hotness handles non-ASCII and spaced paths ok')
  } finally {
    await rm(repoDir, { recursive: true, force: true })
  }
} else {
  console.log('git unavailable; skipped non-ASCII hotness test')
}

function find(node, selector) {
  if (node.selector === selector) return node
  for (const child of node.children ?? []) {
    const found = find(child, selector)
    if (found !== undefined) return found
  }
  return undefined
}

function collectModuleLeaves(nodes, output = []) {
  for (const node of nodes) {
    if (node.kind === 'group' && node.isModuleLeaf) output.push(node)
    collectModuleLeaves(node.children ?? [], output)
  }
  return output
}

function collectFileNodes(nodes, output = []) {
  for (const node of nodes) {
    if (node.kind === 'file') output.push(node)
    collectFileNodes(node.children ?? [], output)
  }
  return output
}

const state = defaultState('session-smoke', cwd)
const groups = [
  { id: 'core', label: 'Core', parent: null, paths: [] },
  { id: 'plugin', label: 'Plugin', parent: 'core', paths: ['plugin'] },
  { id: 'scripts', label: 'Scripts', parent: 'core', paths: ['scripts'] },
  { id: 'docs', label: 'Docs', parent: null, paths: ['docs', 'README.md'] },
]
const leafSelectors = ['group:plugin', 'group:scripts', 'group:docs']
applyPatch(state, 'latest', {
  grouping: { mode: 'groups', groups },
  mapping: { area: 'moduleSize', height: 'importance', color: 'module' },
  importance: [
    { path: 'group:plugin', score: 0.9 },
    { path: 'group:scripts', score: 0.3 },
    { path: 'group:docs', score: 0.5 },
    { path: 'group:core', score: 0.6 },
  ],
  collapse: leafSelectors,
})
let view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.ok(find(view.tree, 'group:plugin')?.isLeaf, 'collapsed leaf module should be a leaf')
assert.equal(find(view.tree, 'group:plugin').markKind, null)
assert.equal(find(view.tree, 'group:plugin').height, 0.9)
assert.ok(view.tree.children.some(child => child.selector === 'group:core'))
const leafAreas = leafSelectors.map(selector => find(view.tree, selector)).filter(Boolean).map(node => node.area)
assert.ok(Math.max(...leafAreas) / Math.min(...leafAreas) <= 4.0001, `leaf area ratio ${Math.max(...leafAreas) / Math.min(...leafAreas)}`)
console.log(`module view ok: leaf areas ratio=${(Math.max(...leafAreas) / Math.min(...leafAreas)).toFixed(2)}, visible files=${view.stats.visibleFiles}`)

applyPatch(state, 'latest', {
  marks: [{ path: 'group:core', kind: 'changed' }, { path: 'plugin/client.js', kind: 'planned' }],
  settings: { plannedColor: '#facc15' },
})
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.equal(find(view.tree, 'group:plugin').markKind, 'changed', 'marks should inherit from parent module')
assert.equal(find(view.tree, 'group:plugin').markColor, state.layers.latest.settings.changedColor)
applyPatch(state, 'latest', { marks: [{ path: 'group:core', kind: null }] })
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.equal(find(view.tree, 'group:plugin').markKind, 'planned', 'collapsed module should show a descendant file mark')
applyPatch(state, 'latest', {
  scores: [{ path: 'plugin/client.js', score: 0.9 }],
  mapping: { color: 'score' },
})
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.equal(find(view.tree, 'group:plugin').score, 0.9, 'collapsed module should reflect a descendant file relevance score')
applyPatch(state, 'latest', { mapping: { color: 'module' } })
applyPatch(state, 'latest', { expand: leafSelectors })
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.ok(find(view.tree, 'group:plugin').children.length > 0, 'expanded leaf module should show files')
assert.ok(find(view.tree, 'plugin/client.js'), 'file nodes should be visible when module is expanded')
console.log('marks and lazy module expansion ok')

applyPatch(state, 'latest', {
  clustering: {
    enabled: true,
    parts: [
      { id: 'impl', label: 'Implementation', paths: ['plugin'] },
      { id: 'rest', label: 'Rest', paths: ['docs', 'scripts', 'README.md'] },
    ],
  },
})
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.ok(view.tree.children.every(child => child.kind === 'cluster'), 'cluster view should put platforms at the top level')
assert.equal(view.tree.children.length, 2)
const clusteredLeaves = collectModuleLeaves(view.tree.children)
assert.ok(clusteredLeaves.length >= 2)
const clusteredLeafSelectors = clusteredLeaves.map(node => node.selector)
assert.equal(new Set(clusteredLeafSelectors).size, clusteredLeafSelectors.length, 'a leaf module must not appear in two clusters')
const clusteredAreas = clusteredLeaves.map(node => node.area)
assert.ok(Math.max(...clusteredAreas) / Math.min(...clusteredAreas) <= 4.0001, 'leaf modules should stay within 4x across cluster platforms')
applyPatch(state, 'latest', { clustering: { active: 'impl' } })
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.equal(view.tree.children.length, 1)
assert.equal(view.tree.children[0].clusterId, 'impl')
applyPatch(state, 'latest', {
  clustering: {
    enabled: true,
    active: null,
    parts: [
      { id: 'a', label: 'A', paths: ['plugin', 'docs'] },
      { id: 'b', label: 'B', paths: ['plugin/host', 'scripts', 'README.md'] },
    ],
  },
})
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
const overlappingFiles = collectFileNodes(view.tree.children)
const overlappingPaths = overlappingFiles.map(node => node.path)
assert.equal(new Set(overlappingPaths).size, overlappingPaths.length, 'a file must not appear in two clusters')
assert.deepEqual(
  view.tree.children.filter(child => child.kind === 'cluster').map(child => child.clusterId).sort(),
  ['a', 'b'],
)
applyPatch(state, 'latest', {
  clustering: {
    enabled: true,
    active: null,
    parts: [
      { id: 'implementation', label: 'Implementation', paths: ['plugin/client.js', 'plugin/host', 'plugin/locale', 'plugin/index.js', 'plugin/icon.svg'] },
      { id: 'testing', label: 'Testing', paths: ['scripts/smoke-vibemap.mjs'] },
      { id: 'tooling', label: 'Tooling', paths: ['scripts/seed-session.sh', 'scripts/dsh-vibemap.sh', 'plugin/package.json', 'plugin/cordis.patch.yml', '.gitignore'] },
    ],
  },
})
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.deepEqual(
  view.tree.children.filter(child => child.kind === 'cluster').map(child => child.clusterId).sort(),
  ['implementation', 'testing', 'tooling'],
  'a cluster part whose files are a subset of a module must still be displayed',
)
applyPatch(state, 'latest', {
  clustering: {
    enabled: true,
    active: null,
    parts: [
      { id: 'code', label: 'Code', paths: ['plugin'] },
      { id: 'docs', label: 'Docs', paths: ['docs', 'README.md'] },
    ],
  },
  filters: { hideDocuments: true },
})
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.deepEqual(
  view.tree.children.filter(child => child.kind === 'cluster').map(child => child.clusterId).sort(),
  ['code'],
  'a documentation-only cluster should disappear while documents are hidden',
)
applyPatch(state, 'latest', { filters: { hideDocuments: false } })
view = await buildView({ base, layer: state.layers.latest, cwd: base.cwd })
assert.deepEqual(
  view.tree.children.filter(child => child.kind === 'cluster').map(child => child.clusterId).sort(),
  ['code', 'docs'],
  'the documentation cluster should return when documents are shown again',
)
applyPatch(state, 'latest', { clustering: { enabled: false } })
console.log('cluster platforms and isolation ok')

applyPatch(state, 'latest', { mapping: { color: 'hotness' } })
const originalColor = state.layers.latest.mapping.color
toggleLayerPalette(state, 'latest')
assert.equal(state.layers.latest.mapping.color, 'module')
toggleLayerPalette(state, 'latest')
assert.equal(state.layers.latest.mapping.color, originalColor)
console.log('palette toggle ok')

applyPatch(state, 'latest', { scores: [{ path: 'group:plugin', score: 0.8 }], mapping: { color: 'score' } })
assert.equal(state.layers.latest.palette.mode, 'custom')
toggleLayerPalette(state, 'latest')
assert.equal(state.layers.latest.mapping.color, 'module')
assert.equal(state.layers.latest.palette.mode, 'default')
assert.ok(state.layers.latest.palette.previous, 'switching to default should remember the previous colors')
toggleLayerPalette(state, 'latest')
assert.equal(state.layers.latest.mapping.color, 'score')
console.log('relevance palette restore ok')

saveArchive(state)
const archivedColor = state.layers.archive.mapping.color
applyPatch(state, 'latest', { mapping: { color: 'module' } })
restoreArchive(state)
assert.equal(state.layers.latest.mapping.color, archivedColor)
assert.equal(state.activeLayer, 'latest')
console.log('archive save/restore ok')

const oldState = {
  version: 1,
  sessionId: 'session-old',
  cwd,
  repo: cwd,
  attached: true,
  activeLayer: 'manual',
  revision: 3,
  layers: {
    auto: { mapping: { area: 'loc', height: 'functions', color: 'fileType' } },
    manual: { mapping: { area: 'loc', height: 'loc', color: 'module' } },
  },
}
const migrated = normalizeState(oldState)
assert.equal(migrated.version, 2)
assert.equal(migrated.activeLayer, 'archive')
assert.equal(migrated.layers.archive.mapping.height, 'loc')
assert.equal(migrated.organization.status, 'done')
console.log('v1 migration ok')

const allPaths = [...base.files.keys()]
const rawModules = []
for (let index = 0; index < 20; index += 1) {
  rawModules.push({
    id: `leaf-${index}`,
    label: `Leaf ${index}`,
    parent: 'parent',
    paths: [allPaths[index % allPaths.length]],
    importance: 0.1 + index * 0.03,
  })
}
rawModules.push({ id: 'parent', label: 'Parent', parent: null, paths: ['plugin'], importance: 0.7 })
const rawClusters = Array.from({ length: 6 }, (_, index) => ({
  id: `c${index}`,
  label: `Cluster ${index}`,
  paths: [allPaths[index % allPaths.length]],
}))
const sanitized = sanitizeOrganizationData({ modules: rawModules, clusters: rawClusters }, base)
const parents = new Set(sanitized.modules.filter(module => module.parent !== null).map(module => module.parent))
const leaves = sanitized.modules.filter(module => !parents.has(module.id))
assert.ok(leaves.length <= 16, `sanitized leaves ${leaves.length}`)
assert.ok(sanitized.clusters.length <= 4, `sanitized clusters ${sanitized.clusters.length}`)
const parentModule = sanitized.modules.find(module => module.id === 'parent')
assert.equal(parentModule.paths.length, 0, 'parent module paths should be stripped')
for (const path of base.files.keys()) {
  assert.ok(leaves.some(module => module.paths.some(prefix => path === prefix || path.startsWith(`${prefix}/`))), `uncovered ${path}`)
}
const patch = organizationLayerPatch(sanitized, base)
assert.equal(patch.mapping.color, base.git?.available ? 'hotness' : 'module')
assert.ok(patch.collapse.length <= 16)
console.log(`organization sanitizer ok: ${sanitized.modules.length} modules, ${leaves.length} leaves, ${sanitized.clusters.length} clusters`)

let organizationRequest
const streamedOrganization = await generateOrganization({
  sessionId: 'session-fake',
  base,
  selection: { provider: 'fake', model: 'fake-model' },
  stream: async function* (options) {
    organizationRequest = options
    yield { type: 'text-delta', text: '```json\n' }
    yield { type: 'text-delta', text: JSON.stringify({
      modules: [
        { id: 'code', label: 'Code', parent: null, paths: ['plugin'], importance: 0.9 },
        { id: 'support', label: 'Support', parent: null, paths: ['docs', 'scripts', 'README.md'], importance: 0.3 },
      ],
      clusters: [
        { id: 'impl', label: 'Implementation', paths: ['plugin'] },
        { id: 'rest', label: 'Rest', paths: ['docs', 'scripts', 'README.md'] },
      ],
    }) }
    yield { type: 'text-delta', text: '\n```' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  },
  logger: { info() {} },
})
assert.equal(organizationRequest.purpose, 'vibe-map-organization')
assert.equal(organizationRequest.messages[0].content[0].text.includes('Directories'), true)
assert.equal(streamedOrganization.modules.length, 2)
assert.equal(streamedOrganization.modules[0].importance, 0.9)
console.log('organization model stream parsing ok')

const home = await mkdtemp(join(tmpdir(), 'vibemap-smoke-'))
try {
  const sessionQuery = {
    async readSession() {
      return { session: { cwd }, events: [] }
    },
  }
  const quietLogger = { info() {}, warn() {} }
  let organizerCalls = 0
  const service = new MapService({ home, sessionQuery, logger: quietLogger })
  const data = {
    modules: [
      { id: 'plugin', label: 'Plugin', parent: null, paths: ['plugin'], importance: 0.9 },
      { id: 'rest', label: 'Rest', parent: null, paths: ['docs', 'scripts', 'README.md'], importance: 0.4 },
    ],
    clusters: [
      { id: 'impl', label: 'Implementation', paths: ['plugin'] },
      { id: 'rest', label: 'Rest', paths: ['docs', 'scripts', 'README.md'] },
    ],
  }
  service.setOrganizer(async () => {
    organizerCalls += 1
    await new Promise(resolve => setTimeout(resolve, 20))
    return data
  })
  const attached = await service.attach('session-service-1', { cwd })
  assert.ok(['working', 'done'].includes(attached.organization.status))
  let current = attached
  for (let attempt = 0; attempt < 100 && current.organization.status === 'working'; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 20))
    current = await service.view('session-service-1')
  }
  assert.equal(current.organization.status, 'done')
  assert.equal(organizerCalls, 1)
  assert.equal(current.layer.grouping.mode, 'groups')
  assert.ok(current.layer.collapsed.length > 0)
  assert.equal(current.organization.source, 'model')
  await access(join(home, 'vibe-map', 'repos'))
  console.log('service organization and cache write ok')

  const legacyDir = join(home, 'vibe-map', 'sessions')
  await mkdir(legacyDir, { recursive: true })
  const writeLegacyState = async (id, raw) => {
    await writeFile(join(legacyDir, `${id}.json`), JSON.stringify(raw), 'utf8')
  }
  const gitRepo = base.git?.available === true
  const expectedLegacyColor = gitRepo ? 'hotness' : 'module'

  await writeLegacyState('session-legacy-module', {
    version: 2,
    sessionId: 'session-legacy-module',
    cwd,
    attached: true,
    activeLayer: 'latest',
    layers: {
      latest: {
        mapping: { color: 'module' },
        grouping: { mode: 'directory', groups: [] },
        viewLevel: 'file',
      },
      archive: null,
    },
    organization: { status: 'done', source: 'model' },
  })
  const legacyModule = await service.view('session-legacy-module')
  assert.equal(legacyModule.layer.mapping.color, expectedLegacyColor, 'legacy module-colored git sessions should adopt hotness on view')

  await writeLegacyState('session-legacy-v1', {
    version: 1,
    sessionId: 'session-legacy-v1',
    cwd,
    attached: true,
    activeLayer: 'auto',
    layers: {
      auto: { mapping: { color: 'fileType' } },
      manual: null,
    },
  })
  const legacyV1 = await service.view('session-legacy-v1')
  assert.equal(legacyV1.layer.mapping.color, gitRepo ? 'hotness' : 'fileType', 'migrated v1 git sessions should adopt hotness on view')

  await writeLegacyState('session-legacy-custom', {
    version: 2,
    sessionId: 'session-legacy-custom',
    cwd,
    attached: true,
    activeLayer: 'latest',
    layers: {
      latest: {
        mapping: { color: 'module' },
        grouping: { mode: 'directory', groups: [] },
        viewLevel: 'file',
        palette: { mode: 'default', previous: { mappingColor: 'fileType', colorOverrides: {} } },
      },
      archive: null,
    },
    organization: { status: 'done', source: 'model' },
  })
  const legacyCustom = await service.view('session-legacy-custom')
  assert.equal(legacyCustom.layer.mapping.color, 'module', 'a recorded custom palette must not be overwritten')
  console.log('legacy git sessions adopt hotness without overriding color choices ok')

  let secondCalls = 0
  const service2 = new MapService({ home, sessionQuery, logger: quietLogger })
  service2.setOrganizer(async () => {
    secondCalls += 1
    return data
  })
  const second = await service2.attach('session-service-2', { cwd })
  assert.equal(second.organization.status, 'done')
  assert.equal(second.organization.source, 'cache')
  assert.equal(secondCalls, 0)
  assert.equal(second.layer.grouping.mode, 'groups')
  console.log('service repository cache reuse ok')

  await service.saveArchive('session-service-1')
  const saved = await service.view('session-service-1')
  assert.equal(saved.hasArchive, true)
  await assert.rejects(
    service.apply('session-service-1', { layer: 'archive', patch: { mapping: { color: 'module' } } }),
    /read-only/,
  )
  const archiveView = await service.apply('session-service-1', { layer: 'archive', patch: {}, activate: true })
  assert.equal(archiveView.activeLayer, 'archive')
  await assert.rejects(service.togglePalette('session-service-1', 'archive'), /read-only/)
  await service.apply('session-service-1', { layer: 'latest', patch: { mapping: { color: 'module' } } })
  const restored = await service.restoreArchive('session-service-1')
  assert.equal(restored.activeLayer, 'latest')
  await service.togglePalette('session-service-1', 'latest')
  const locked = await service.apply('session-service-1', { layer: 'latest', patch: { locked: true } })
  assert.equal(locked.layer.locked, true)
  const unlocked = await service.apply('session-service-1', { layer: 'latest', patch: { locked: false } })
  assert.equal(unlocked.layer.locked, false)
  const moduleLevel = await service.setViewLevel('session-service-1', 'module')
  assert.equal(moduleLevel.layer.viewLevel, 'module')
  assert.equal(moduleLevel.layer.granularity, 'file')
  assert.ok(moduleLevel.layer.collapsed.length > 0)
  assert.equal(moduleLevel.layer.expanded.length, 0)
  const fileLevel = await service.setViewLevel('session-service-1', 'file')
  assert.equal(fileLevel.layer.viewLevel, 'file')
  assert.equal(fileLevel.layer.collapsed.length, 0)
  assert.equal(fileLevel.layer.expanded.length, 0)
  const functionLevel = await service.setViewLevel('session-service-1', 'function')
  assert.equal(functionLevel.layer.viewLevel, 'function')
  assert.equal(functionLevel.layer.granularity, 'function')
  assert.equal(functionLevel.layer.expanded.length, base.files.size)
  console.log('service save/restore/palette/lock/level ok')
} finally {
  await rm(home, { recursive: true, force: true })
}

const failureHome = await mkdtemp(join(tmpdir(), 'vibemap-smoke-failure-'))
try {
  const sessionQuery = {
    async readSession() {
      return { session: { cwd }, events: [] }
    },
  }
  const quietLogger = { info() {}, warn() {} }
  const noModel = new MapService({ home: failureHome, sessionQuery, logger: quietLogger })
  const failedAttach = await noModel.attach('session-no-model', { cwd })
  assert.equal(failedAttach.organization.status, 'failed')
  assert.equal(failedAttach.organization.error.includes('model'), true)
  assert.equal(failedAttach.layer.mapping.height, 'loc')
  assert.equal(failedAttach.layer.grouping.mode, 'directory')
  console.log('service no-model fallback ok')

  const failing = new MapService({ home: failureHome, sessionQuery, logger: quietLogger })
  failing.setOrganizer(async () => {
    throw new Error('boom')
  })
  let current = await failing.attach('session-failing-model', { cwd })
  for (let attempt = 0; attempt < 100 && current.organization.status === 'working'; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 20))
    current = await failing.view('session-failing-model')
  }
  assert.equal(current.organization.status, 'failed')
  assert.equal(current.organization.error, 'boom')
  assert.equal(current.layer.mapping.height, 'loc')
  console.log('service model failure fallback ok')
} finally {
  await rm(failureHome, { recursive: true, force: true })
}

console.log('ALL SMOKE TESTS PASSED')
