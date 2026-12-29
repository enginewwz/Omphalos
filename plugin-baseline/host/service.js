import { readFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { buildView } from './view.js'
import { scanRepository } from './scan.js'
import {
  applyPatch, cloneLayer, defaultState, normalizeState, syncLayers, touchRevision,
} from './state.js'
import { cleanPath, readJsonFile, toPosix, validateSessionId, writeJsonAtomic } from './util.js'

function summaryOfLayer(layer) {
  return {
    mapping: { ...layer.mapping },
    sort: layer.sort,
    sortDir: layer.sortDir,
    granularity: layer.granularity,
    grouping: { mode: layer.grouping.mode, groupCount: layer.grouping.groups.length },
    hidden: layer.hidden.length,
    collapsed: layer.collapsed.length,
    expanded: layer.expanded.length,
    emphasis: Object.keys(layer.emphasis).length,
    style: Object.keys(layer.style).length,
    scores: Object.keys(layer.scores).length,
    notes: Object.keys(layer.notes ?? {}).length,
    filters: { hideDocuments: layer.filters?.hideDocuments === true },
    focus: layer.focus,
  }
}

function validatePatchTargets(base, state, layerName, patch) {
  const layer = state.layers[layerName]
  const validGroups = new Set(layer.grouping.groups.map(group => group.id))
  validGroups.add('other')
  const checkSelector = (value, label) => {
    if (typeof value !== 'string' || value === '') throw new Error(`${label} must be a selector`)
    if (value.startsWith('group:')) {
      if (!validGroups.has(value.slice(6))) throw new Error(`${label} names an unknown group: ${value}`)
      return
    }
    const path = value.split('#')[0]
    if (!base.byPath.has(path)) throw new Error(`${label} names an unknown path: ${value}`)
  }
  if (patch.grouping !== undefined) {
    const grouping = layer.grouping
    for (const group of grouping.groups) {
      for (const path of group.paths) {
        if (!base.byPath.has(path)) throw new Error(`group "${group.label}" names an unknown path: ${path}`)
      }
    }
  }
  if (patch.emphasis !== undefined) {
    for (const entry of patch.emphasis) {
      if (entry.level === null) continue
      checkSelector(entry.path, 'emphasis.path')
    }
  }
  if (patch.style !== undefined) {
    for (const entry of patch.style) {
      if (entry.color === null && entry.height === null) continue
      checkSelector(entry.path, 'style.path')
    }
  }
  if (patch.scores !== undefined) {
    for (const entry of patch.scores) {
      if (entry.score === null) continue
      checkSelector(entry.path, 'scores.path')
    }
  }
  if (patch.notes !== undefined) {
    for (const entry of patch.notes) {
      if (entry.text === null) continue
      checkSelector(entry.path, 'notes.path')
    }
  }
  for (const [key, label] of [['hide', 'hide'], ['collapse', 'collapse'], ['expand', 'expand']]) {
    if (patch[key] === undefined) continue
    for (const selector of patch[key]) checkSelector(selector, `${label} entry`)
  }
  if (patch.focus !== undefined && patch.focus !== null) checkSelector(patch.focus, 'focus')
}

export class MapService {
  constructor({ home, sessionQuery, logger = console }) {
    this.home = home
    this.sessionQuery = sessionQuery
    this.logger = logger
    this.baseCache = new Map()
    this.dirty = new Set()
    this.scans = new Map()
    this.locks = new Map()
  }

  stateDir() {
    return join(this.home, 'omphalos-baseline', 'sessions')
  }

  stateFile(sessionId) {
    validateSessionId(sessionId)
    return join(this.stateDir(), `${sessionId}.json`)
  }

  async readState(sessionId) {
    const raw = await readJsonFile(this.stateFile(sessionId))
    if (raw === undefined) return undefined
    return normalizeState(raw)
  }

  readStateSync(sessionId) {
    try {
      validateSessionId(sessionId)
      const raw = JSON.parse(readFileSync(this.stateFile(sessionId), 'utf8'))
      return normalizeState(raw)
    } catch {
      return undefined
    }
  }

  async saveState(state) {
    await writeJsonAtomic(this.stateFile(state.sessionId), state)
  }

  withLock(sessionId, task) {
    const previous = this.locks.get(sessionId) ?? Promise.resolve()
    const run = previous.catch(() => {}).then(task)
    const tail = run.catch(() => {})
    this.locks.set(sessionId, tail)
    tail.finally(() => {
      if (this.locks.get(sessionId) === tail) this.locks.delete(sessionId)
    })
    return run
  }

  async sessionCwd(sessionId) {
    const snapshot = await this.sessionQuery.readSession(validateSessionId(sessionId))
    let cwd = snapshot.session?.cwd
    for (const event of snapshot.events ?? []) {
      if (event.type === 'working-directory/change' && typeof event.data?.cwd === 'string') {
        cwd = event.data.cwd
      }
    }
    if (typeof cwd !== 'string' || cwd === '') throw new Error('this session has no working directory')
    return resolve(cwd)
  }

  async isAttached(sessionId) {
    try {
      const state = await this.readState(validateSessionId(sessionId))
      return state?.attached === true
    } catch {
      return false
    }
  }

  markDirty(sessionId) {
    this.dirty.add(sessionId)
  }

  invalidateBase(sessionId) {
    this.baseCache.delete(sessionId)
    this.dirty.add(sessionId)
  }

  async ensureBase(sessionId, cwd, force = false) {
    const cached = this.baseCache.get(sessionId)
    if (!force && !this.dirty.has(sessionId) && cached !== undefined && cached.cwd === cwd) {
      return cached.base
    }
    const existing = this.scans.get(sessionId)
    if (!force && existing !== undefined && existing.cwd === cwd) return existing.promise
    const promise = scanRepository(cwd).then(base => {
      this.baseCache.set(sessionId, { cwd: base.cwd, base, scannedAt: base.scannedAt })
      this.dirty.delete(sessionId)
      return base
    }).finally(() => {
      const current = this.scans.get(sessionId)
      if (current?.promise === promise) this.scans.delete(sessionId)
    })
    this.scans.set(sessionId, { cwd, promise })
    return promise
  }

  payload(state, base, view) {
    return {
      exists: true,
      attached: state.attached,
      sessionId: state.sessionId,
      cwd: base.cwd,
      revision: state.revision,
      activeLayer: state.activeLayer,
      layer: view.layer,
      layers: {
        auto: summaryOfLayer(state.layers.auto),
        manual: summaryOfLayer(state.layers.manual),
      },
      tree: view.tree,
      legend: view.legend,
      stats: view.stats,
      hiddenItems: view.hiddenItems,
      warnings: base.warnings,
      scannedAt: base.scannedAt,
    }
  }

  async buildPayload(state, base, layerName) {
    const view = await buildView({
      base,
      layer: state.layers[layerName],
      cwd: base.cwd,
    })
    return this.payload(state, base, view)
  }

  async attach(sessionId, options = {}) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const currentCwd = resolve(options.cwd ?? await this.sessionCwd(sessionId))
      const info = await stat(currentCwd).catch(() => undefined)
      if (info === undefined || !info.isDirectory()) throw new Error(`working directory is unavailable: ${currentCwd}`)
      let state = await this.readState(sessionId)
      const fresh = state === undefined
      if (state === undefined) {
        state = defaultState(sessionId, currentCwd)
      } else {
        state.cwd = currentCwd
        state.repo = currentCwd
      }
      const base = await this.ensureBase(sessionId, currentCwd, true)
      state.cwd = base.cwd
      state.repo = base.cwd
      state.attached = true
      state.revision += 1
      state.updatedAt = Date.now()
      await this.saveState(state)
      if (fresh) this.logger.info?.('omphalos-baseline: attached %s (%s)', sessionId, currentCwd)
      return this.buildPayload(state, base, state.activeLayer)
    })
  }

  async view(sessionId) {
    validateSessionId(sessionId)
    const state = await this.readState(sessionId)
    if (state === undefined) return { exists: false, sessionId }
    if (!state.attached) {
      return {
        exists: true,
        attached: false,
        sessionId,
        cwd: state.cwd,
        revision: state.revision,
        activeLayer: state.activeLayer,
        layers: {
          auto: summaryOfLayer(state.layers.auto),
          manual: summaryOfLayer(state.layers.manual),
        },
      }
    }
    const base = await this.ensureBase(sessionId, state.cwd)
    return this.buildPayload(state, base, state.activeLayer)
  }

  async apply(sessionId, { layer, patch, activate = false }) {
    validateSessionId(sessionId)
    if (layer !== 'auto' && layer !== 'manual') throw new Error('layer must be auto or manual')
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('patch must be an object')
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      const base = await this.ensureBase(sessionId, state.cwd)
      const preview = structuredClone(state)
      applyPatch(preview, layer, patch)
      validatePatchTargets(base, preview, layer, patch)
      preview.activeLayer = activate ? layer : preview.activeLayer
      await this.saveState(preview)
      return this.buildPayload(preview, base, preview.activeLayer)
    })
  }

  async sync(sessionId, { from, to }) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      const base = await this.ensureBase(sessionId, state.cwd)
      const preview = structuredClone(state)
      syncLayers(preview, from, to)
      await this.saveState(preview)
      return this.buildPayload(preview, base, preview.activeLayer)
    })
  }

  async detach(sessionId) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      state.attached = false
      touchRevision(state)
      await this.saveState(state)
      return {
        exists: true,
        attached: false,
        sessionId,
        cwd: state.cwd,
        revision: state.revision,
        activeLayer: state.activeLayer,
      }
    })
  }

  async refresh(sessionId) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) return this.view(sessionId)
      const cwd = await this.sessionCwd(sessionId)
      const base = await this.ensureBase(sessionId, cwd, true)
      if (state.cwd !== base.cwd) {
        state.cwd = base.cwd
        state.repo = base.cwd
        state.revision += 1
        state.updatedAt = Date.now()
        await this.saveState(state)
      }
      return this.buildPayload(state, base, state.activeLayer)
    })
  }

  async noteWorkingDirectory(sessionId, cwd) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined || state.attached !== true) return
      const nextCwd = resolve(cwd)
      if (state.cwd === nextCwd) return
      state.cwd = nextCwd
      state.repo = nextCwd
      this.invalidateBase(sessionId)
      touchRevision(state)
      await this.saveState(state)
    })
  }

  async inspect(sessionId, options = {}) {
    validateSessionId(sessionId)
    const state = await this.readState(sessionId)
    if (state === undefined) throw new Error('map is not attached to this session')
    if (state.attached !== true) throw new Error('map is not attached to this session')
    const base = await this.ensureBase(sessionId, state.cwd)
    const view = await this.buildPayload(state, base, state.activeLayer)
    return { state, base, view, path: options.path }
  }
}

export function layerSummary(layer) {
  return summaryOfLayer(layer)
}

export function stateLayer(state, name) {
  return cloneLayer(state.layers[name])
}

export { cleanPath, toPosix }
