import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { buildView } from './view.js'
import { scanRepository } from './scan.js'
import {
  applyPatch, cloneLayer, defaultState, normalizeLayer, normalizeState, restoreArchive,
  saveArchive, toggleLayerPalette, touchRevision, VIEW_LEVELS,
} from './state.js'
import { organizationLayerPatch, sanitizeOrganizationData } from './organize.js'
import { cleanPath, isRecord, readJsonFile, toPosix, validateSessionId, writeJsonAtomic } from './util.js'

const ORGANIZATION_FILE_VERSION = 1

function usesUntouchedLegacyColor(state, layer) {
  if (layer.palette?.previous !== null && layer.palette?.previous !== undefined) return false
  if (Object.values(layer.style ?? {}).some(style => style.color !== undefined)) return false
  if (layer.mapping.color === 'module') return true
  return layer.mapping.color === 'fileType' && state.organization?.source === 'migration'
}

function summaryOfLayer(layer) {
  const parents = new Set(layer.grouping.groups
    .filter(group => group.parent !== null)
    .map(group => group.parent))
  return {
    mapping: { ...layer.mapping },
    sort: layer.sort,
    sortDir: layer.sortDir,
    granularity: layer.granularity,
    viewLevel: layer.viewLevel,
    locked: layer.locked === true,
    grouping: {
      mode: layer.grouping.mode,
      groupCount: layer.grouping.groups.length,
      leafModules: layer.grouping.groups.filter(group => !parents.has(group.id)).length,
    },
    hidden: layer.hidden.length,
    collapsed: layer.collapsed.length,
    expanded: layer.expanded.length,
    emphasis: Object.keys(layer.emphasis).length,
    style: Object.keys(layer.style).length,
    scores: Object.keys(layer.scores).length,
    importance: Object.keys(layer.importance ?? {}).length,
    notes: Object.keys(layer.notes ?? {}).length,
    marks: Object.keys(layer.marks ?? {}).length,
    filters: { hideDocuments: layer.filters?.hideDocuments === true },
    focus: layer.focus,
    settings: { ...layer.settings },
    clustering: {
      enabled: layer.clustering?.enabled === true,
      active: layer.clustering?.active ?? null,
      parts: layer.clustering?.parts?.length ?? 0,
    },
    palette: {
      mode: layer.palette?.mode ?? 'default',
      hasPrevious: layer.palette?.previous !== null && layer.palette?.previous !== undefined,
    },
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
  if (patch.importance !== undefined) {
    for (const entry of patch.importance) {
      if (entry.score === null) continue
      checkSelector(entry.path, 'importance.path')
    }
  }
  if (patch.notes !== undefined) {
    for (const entry of patch.notes) {
      if (entry.text === null) continue
      checkSelector(entry.path, 'notes.path')
    }
  }
  if (patch.marks !== undefined) {
    for (const entry of patch.marks) {
      if (entry.kind === null) continue
      checkSelector(entry.path, 'marks.path')
    }
  }
  if (patch.clustering !== undefined && patch.clustering.parts !== undefined) {
    for (const part of layer.clustering.parts) {
      for (const path of part.paths) {
        if (!base.byPath.has(path)) throw new Error(`cluster "${part.label}" names an unknown path: ${path}`)
      }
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
    this.organizer = null
    this.organizing = new Map()
    this.repoOrganizing = new Map()
  }

  setOrganizer(organizer) {
    this.organizer = typeof organizer === 'function' ? organizer : null
  }

  stateDir() {
    return join(this.home, 'vibe-map', 'sessions')
  }

  stateFile(sessionId) {
    validateSessionId(sessionId)
    return join(this.stateDir(), `${sessionId}.json`)
  }

  repoCacheFile(cwd) {
    const key = createHash('sha1').update(cwd).digest('hex').slice(0, 24)
    return join(this.home, 'vibe-map', 'repos', `${key}.json`)
  }

  async readRepoOrganization(cwd) {
    let raw
    try {
      raw = await readJsonFile(this.repoCacheFile(cwd))
    } catch (error) {
      this.logger.warn?.('vibe-map: ignored an unreadable repository organization cache: %s', error instanceof Error ? error.message : String(error))
      return undefined
    }
    if (raw === undefined || !isRecord(raw)) return undefined
    if (raw.cwd !== cwd) return undefined
    if (!Array.isArray(raw.modules)) return undefined
    return {
      modules: raw.modules,
      clusters: Array.isArray(raw.clusters) ? raw.clusters : [],
    }
  }

  async writeRepoOrganization(cwd, data) {
    await writeJsonAtomic(this.repoCacheFile(cwd), {
      version: ORGANIZATION_FILE_VERSION,
      cwd,
      createdAt: Date.now(),
      modules: data.modules,
      clusters: data.clusters,
    })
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

  adoptGitHotnessDefault(state, base) {
    if (state.attached !== true) return false
    if (base.git?.available !== true) return false
    if (state.activeLayer !== 'latest') return false
    const layer = state.layers.latest
    if (layer === null || layer === undefined) return false
    if (!usesUntouchedLegacyColor(state, layer)) return false
    applyPatch(state, 'latest', { mapping: { color: 'hotness' } })
    return true
  }

  async ensureGitHotnessDefault(sessionId, base) {
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined || state.cwd !== base.cwd) return state
      if (!this.adoptGitHotnessDefault(state, base)) return state
      await this.saveState(state)
      return state
    })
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
        latest: summaryOfLayer(state.layers.latest),
        archive: state.layers.archive === null ? null : summaryOfLayer(state.layers.archive),
      },
      hasArchive: state.layers.archive !== null,
      archiveUpdatedAt: state.archiveUpdatedAt,
      organization: state.organization,
      git: {
        available: base.git?.available === true,
        commits: base.git?.commits ?? 0,
        window: base.git?.window ?? 0,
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

  markOrganizationFailedLocked(state, base, error) {
    const message = error instanceof Error ? error.message : String(error)
    const latest = state.layers.latest
    if (latest.grouping.mode === 'directory' && Object.keys(latest.importance ?? {}).length === 0) {
      try {
        const mapping = {
          area: 'moduleSize',
          height: 'loc',
          color: base.git?.available === true ? 'hotness' : 'module',
        }
        if (
          latest.mapping.area !== mapping.area
          || latest.mapping.height !== mapping.height
          || latest.mapping.color !== mapping.color
        ) {
          applyPatch(state, 'latest', { mapping })
        }
      } catch (cause) {
        this.logger.warn?.('vibe-map: failed to apply fallback mapping: %s', cause instanceof Error ? cause.message : String(cause))
      }
    }
    state.organization = {
      status: 'failed',
      error: message.slice(0, 1000),
      source: null,
      updatedAt: Date.now(),
    }
    touchRevision(state)
  }

  async prepareOrganizationLocked(sessionId, state, base, options = {}) {
    const force = options.force === true
    if (state.attached !== true) return 'none'
    if (!force && state.organization.status === 'done') return 'none'
    if (state.organization.status === 'working' && this.organizing.has(sessionId)) return 'none'
    if (force && state.organization.status === 'working' && this.organizing.has(sessionId)) return 'none'

    if (!force) {
      const cached = await this.readRepoOrganization(base.cwd)
      if (cached !== undefined) {
        try {
          const data = sanitizeOrganizationData(cached, base)
          const preview = structuredClone(state)
          applyPatch(preview, 'latest', organizationLayerPatch(data, base))
          preview.organization = {
            status: 'done',
            error: null,
            source: 'cache',
            updatedAt: Date.now(),
          }
          Object.assign(state, preview)
          return 'applied'
        } catch (error) {
          this.logger.warn?.('vibe-map: ignored an unusable repository organization cache: %s', error instanceof Error ? error.message : String(error))
        }
      }
    }

    if (typeof this.organizer !== 'function') {
      this.markOrganizationFailedLocked(state, base, 'the session model is unavailable')
      return 'failed'
    }
    state.organization = {
      status: 'working',
      error: null,
      source: null,
      updatedAt: Date.now(),
    }
    touchRevision(state)
    return 'start'
  }

  scheduleModelOrganization(sessionId, base) {
    if (this.organizing.has(sessionId)) return
    let repoPromise = this.repoOrganizing.get(base.cwd)
    if (repoPromise === undefined) {
      const run = (async () => {
        if (typeof this.organizer !== 'function') throw new Error('the session model is unavailable')
        const data = await this.organizer({ sessionId, base })
        if (!isRecord(data) || !Array.isArray(data.modules)) {
          throw new Error('the organizer returned an invalid result')
        }
        try {
          await this.writeRepoOrganization(base.cwd, data)
        } catch (error) {
          this.logger.warn?.('vibe-map: could not cache repository organization: %s', error instanceof Error ? error.message : String(error))
        }
        return data
      })()
      repoPromise = run.finally(() => {
        if (this.repoOrganizing.get(base.cwd) === repoPromise) this.repoOrganizing.delete(base.cwd)
      })
      this.repoOrganizing.set(base.cwd, repoPromise)
    }
    const promise = repoPromise
      .then(data => this.completeOrganization(sessionId, base, data))
      .catch(error => this.failOrganization(sessionId, base, error))
      .finally(() => {
        if (this.organizing.get(sessionId) === promise) this.organizing.delete(sessionId)
      })
    this.organizing.set(sessionId, promise)
  }

  async completeOrganization(sessionId, base, data) {
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined || state.attached !== true) return
      if (state.cwd !== base.cwd) return
      if (state.organization.status !== 'working') return
      let canonical
      try {
        canonical = sanitizeOrganizationData(data, base)
      } catch (error) {
        this.markOrganizationFailedLocked(state, base, error)
        await this.saveState(state)
        return
      }
      const preview = structuredClone(state)
      applyPatch(preview, 'latest', organizationLayerPatch(canonical, base))
      preview.organization = {
        status: 'done',
        error: null,
        source: 'model',
        updatedAt: Date.now(),
      }
      await this.saveState(preview)
    })
  }

  async failOrganization(sessionId, base, error) {
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined || state.attached !== true) return
      if (state.organization.status !== 'working') return
      this.markOrganizationFailedLocked(state, base, error)
      await this.saveState(state)
    })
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
      const plan = await this.prepareOrganizationLocked(sessionId, state, base)
      if (plan === 'start') this.scheduleModelOrganization(sessionId, base)
      this.adoptGitHotnessDefault(state, base)
      await this.saveState(state)
      if (fresh) this.logger.info?.('vibe-map: attached %s (%s)', sessionId, currentCwd)
      return this.buildPayload(state, base, state.activeLayer)
    })
  }

  async view(sessionId) {
    validateSessionId(sessionId)
    let state = await this.readState(sessionId)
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
          latest: summaryOfLayer(state.layers.latest),
          archive: state.layers.archive === null ? null : summaryOfLayer(state.layers.archive),
        },
        hasArchive: state.layers.archive !== null,
        archiveUpdatedAt: state.archiveUpdatedAt,
        organization: state.organization,
      }
    }
    if (state.organization.status === 'working' && !this.organizing.has(sessionId)) {
      await this.withLock(sessionId, async () => {
        const current = await this.readState(sessionId)
        if (current?.attached === true && current.organization.status === 'working' && !this.organizing.has(sessionId)) {
          const base = await this.ensureBase(sessionId, current.cwd)
          this.markOrganizationFailedLocked(current, base, 'the organization was interrupted; retry from the map')
          await this.saveState(current)
        }
      })
      state = await this.readState(sessionId)
      if (state === undefined) return { exists: false, sessionId }
    }
    const base = await this.ensureBase(sessionId, state.cwd)
    state = await this.ensureGitHotnessDefault(sessionId, base)
    if (state === undefined) return { exists: false, sessionId }
    return this.buildPayload(state, base, state.activeLayer)
  }

  async apply(sessionId, { layer, patch, activate = false }) {
    validateSessionId(sessionId)
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('patch must be an object')
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      const target = layer === undefined ? state.activeLayer : layer
      if (target !== 'latest' && target !== 'archive') throw new Error('layer must be latest or archive')
      if (state.layers[target] === null) throw new Error('the archive is empty; save Latest to archive first')
      if (target === 'archive' && Object.keys(patch).length > 0) {
        throw new Error('the archive is read-only; restore it to Latest to edit it')
      }
      const base = await this.ensureBase(sessionId, state.cwd)
      const preview = structuredClone(state)
      applyPatch(preview, target, patch)
      validatePatchTargets(base, preview, target, patch)
      preview.activeLayer = activate ? target : preview.activeLayer
      await this.saveState(preview)
      return this.buildPayload(preview, base, preview.activeLayer)
    })
  }

  async saveArchive(sessionId) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      const base = await this.ensureBase(sessionId, state.cwd)
      const preview = structuredClone(state)
      saveArchive(preview)
      await this.saveState(preview)
      return this.buildPayload(preview, base, preview.activeLayer)
    })
  }

  async restoreArchive(sessionId) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      if (state.layers.archive === null) throw new Error('the archive is empty; save Latest to archive first')
      const base = await this.ensureBase(sessionId, state.cwd)
      const preview = structuredClone(state)
      restoreArchive(preview)
      await this.saveState(preview)
      return this.buildPayload(preview, base, preview.activeLayer)
    })
  }

  async togglePalette(sessionId, layerName) {
    validateSessionId(sessionId)
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      const base = await this.ensureBase(sessionId, state.cwd)
      const preview = structuredClone(state)
      const target = layerName === undefined ? preview.activeLayer : layerName
      if (target === 'archive') throw new Error('the archive is read-only; restore it to Latest to edit it')
      toggleLayerPalette(preview, target)
      await this.saveState(preview)
      return this.buildPayload(preview, base, preview.activeLayer)
    })
  }

  async setViewLevel(sessionId, level) {
    validateSessionId(sessionId)
    if (!VIEW_LEVELS.includes(level)) throw new Error('level must be module, file, or function')
    return this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      const target = state.activeLayer
      if (target === 'archive') throw new Error('the archive is read-only; restore it to Latest to edit it')
      const base = await this.ensureBase(sessionId, state.cwd)
      const preview = structuredClone(state)
      const layer = preview.layers[target]
      if (level === 'module') {
        if (layer.grouping.mode === 'groups') {
          const parents = new Set(layer.grouping.groups
            .filter(group => group.parent !== null)
            .map(group => group.parent))
          const leafSelectors = layer.grouping.groups
            .filter(group => !parents.has(group.id))
            .map(group => `group:${group.id}`)
          leafSelectors.push('group:other')
          layer.collapsed = leafSelectors
        } else {
          layer.collapsed = [...base.directories.keys()]
            .filter(path => path !== '')
            .sort((left, right) => left.localeCompare(right))
        }
        layer.expanded = []
        layer.granularity = 'file'
      } else if (level === 'file') {
        layer.collapsed = []
        layer.expanded = []
        layer.granularity = 'file'
      } else {
        layer.collapsed = []
        layer.expanded = [...base.files.keys()].sort((left, right) => left.localeCompare(right))
        layer.granularity = 'function'
      }
      layer.viewLevel = level
      preview.layers[target] = normalizeLayer(layer, `layers.${target}`)
      touchRevision(preview)
      await this.saveState(preview)
      return this.buildPayload(preview, base, preview.activeLayer)
    })
  }

  async organize(sessionId, options = {}) {
    validateSessionId(sessionId)
    await this.withLock(sessionId, async () => {
      const state = await this.readState(sessionId)
      if (state === undefined) throw new Error('map is not attached to this session')
      if (state.attached !== true) throw new Error('map is not attached to this session')
      const base = await this.ensureBase(sessionId, state.cwd)
      const plan = await this.prepareOrganizationLocked(sessionId, state, base, { force: options.force === true })
      if (plan === 'start') this.scheduleModelOrganization(sessionId, base)
      await this.saveState(state)
    })
    return this.view(sessionId)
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
        layers: {
          latest: summaryOfLayer(state.layers.latest),
          archive: state.layers.archive === null ? null : summaryOfLayer(state.layers.archive),
        },
        hasArchive: state.layers.archive !== null,
        archiveUpdatedAt: state.archiveUpdatedAt,
        organization: state.organization,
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
      let changed = false
      if (state.cwd !== base.cwd) {
        state.cwd = base.cwd
        state.repo = base.cwd
        state.revision += 1
        state.updatedAt = Date.now()
        changed = true
      }
      if (this.adoptGitHotnessDefault(state, base)) changed = true
      if (changed) await this.saveState(state)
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
      state.organization = {
        status: 'idle',
        error: null,
        source: null,
        updatedAt: Date.now(),
      }
      touchRevision(state)
      await this.saveState(state)
      try {
        const base = await this.ensureBase(sessionId, nextCwd, true)
        const plan = await this.prepareOrganizationLocked(sessionId, state, base)
        if (plan === 'start') this.scheduleModelOrganization(sessionId, base)
        this.adoptGitHotnessDefault(state, base)
        await this.saveState(state)
      } catch (error) {
        this.logger.warn?.('vibe-map: could not organize the new working directory: %s', error instanceof Error ? error.message : String(error))
      }
    })
  }

  async inspect(sessionId, options = {}) {
    validateSessionId(sessionId)
    const state = await this.readState(sessionId)
    if (state === undefined) throw new Error('map is not attached to this session')
    if (state.attached !== true) throw new Error('map is not attached to this session')
    const base = await this.ensureBase(sessionId, state.cwd)
    const layerName = options.layer === 'latest' || options.layer === 'archive'
      ? options.layer
      : state.activeLayer
    if (state.layers[layerName] === null) throw new Error('the archive is empty; save Latest to archive first')
    const view = await this.buildPayload(state, base, layerName)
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
