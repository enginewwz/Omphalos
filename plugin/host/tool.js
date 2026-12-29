import { isRecord } from './util.js'

const NULLABLE_STRING = {
  oneOf: [
    { type: 'string' },
    { type: 'null', const: null },
  ],
}

const NULLABLE_NUMBER = {
  oneOf: [
    { type: 'number' },
    { type: 'null', const: null },
  ],
}

function mappingSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    description: 'Choose which properties drive the map. Defaults: area=moduleSize, height=importance, color=module for non-git repositories and hotness for git repositories. score is relevance to the current user question; importance is structural importance judged by the model; hotness is the count of recent commits touching the leaf; moduleSize is sqrt(lines of code × files), with leaf-module display areas kept within 4×.',
    properties: {
      area: { type: 'string', enum: ['loc', 'bytes', 'score', 'moduleSize'], description: 'Area weight.' },
      height: { type: 'string', enum: ['loc', 'bytes', 'score', 'functions', 'importance', 'hotness'], description: 'Cuboid height.' },
      color: { type: 'string', enum: ['fileType', 'loc', 'bytes', 'score', 'module', 'hotness', 'importance'], description: 'Cuboid color. module is the default module palette; score is the relevance gradient.' },
    },
  }
}

function groupingSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    description: 'How to group files. directory keeps the working-directory tree; groups replaces the top level with named modules. groups is a flat list: a module with parent set to another module id is a child of that module. Parent modules must not list paths; leaf modules (no child modules) contain path prefixes. Group paths are repo-relative directory/file prefixes; unmatched files go to an Other group. Leaf modules start collapsed, so their files stay hidden until expanded.',
    properties: {
      mode: { type: 'string', enum: ['directory', 'groups'], description: 'directory or groups.' },
      groups: {
        type: 'array',
        description: 'Flat module list for groups mode. Use parent to build a hierarchy; leaf modules contain paths, parent modules contain child modules.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', description: 'Optional stable id; generated when omitted.' },
            label: { type: 'string', description: 'Display label.' },
            parent: { ...NULLABLE_STRING, description: 'Parent module id, or null/omitted for a root module.' },
            paths: {
              type: 'array',
              items: { type: 'string' },
              description: 'Repo-relative file or directory paths included directly in this module. Parent modules must leave this empty; leaf modules must fill it.',
            },
          },
          required: ['label', 'paths'],
        },
      },
    },
    required: ['mode'],
  }
}

function clusteringSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    description: 'Experimental independent cluster platforms. parts splits the project into separately displayed, preferably disjoint rectangles (up to 4 at startup; more can be requested later). Each file is assigned to one cluster by its longest matching path prefix; a leaf module whose files span clusters appears in each with its own portion. enabled toggles the clustered view; active isolates one cluster id or null for all.',
    properties: {
      enabled: { type: 'boolean', description: 'Show or hide the independent cluster platforms.' },
      active: { ...NULLABLE_STRING, description: 'Cluster id to isolate, or null to show all clusters.' },
      parts: {
        type: 'array',
        description: 'Independent project parts, each with path prefixes. Unrelated parts such as implementation and tests can be separated.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', description: 'Optional stable id; generated when omitted.' },
            label: { type: 'string', description: 'Display label.' },
            paths: { type: 'array', items: { type: 'string' }, description: 'Repo-relative file or directory prefixes.' },
          },
          required: ['label', 'paths'],
        },
      },
    },
  }
}

function settingsSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    description: 'Behaviour settings for this layer. relevanceColoring lets the agent proactively recolor modules by relevance when the user asks a project question. changeHighlighting lets the agent mark planned edits and completed changes. Colors are CSS colors.',
    properties: {
      relevanceColoring: { type: 'boolean', description: 'Enable proactive relevance-gradient coloring.' },
      changeHighlighting: { type: 'boolean', description: 'Enable planned and changed edit highlights.' },
      plannedColor: { type: 'string', description: 'CSS color for planned changes.' },
      changedColor: { type: 'string', description: 'CSS color for completed changes.' },
    },
  }
}

export function toolParameters() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      action: {
        type: 'string',
        enum: ['inspect', 'update', 'toggle-palette'],
        description: 'inspect returns a compact overview of the latest layer and optionally drills into one selector. update applies patch to the latest layer. toggle-palette switches the latest layer between the default module palette and the previous color scheme.',
      },
      activate: {
        type: 'boolean',
        description: 'For update: when true, switch the displayed view to Latest after updating.',
      },
      path: {
        type: 'string',
        description: 'Inspect-only selector: repo-relative file/directory path, group:<id>, or cluster:<id>. Omit for a top-level overview.',
      },
      patch: {
        type: 'object',
        additionalProperties: false,
        description: 'Changes to apply to the latest layer. Only supplied fields change. Directory/group target selections inherit down to their leaf cells.',
        properties: {
          mapping: mappingSchema(),
          sort: { type: 'string', enum: ['loc', 'bytes', 'score', 'name', 'importance', 'hotness', 'moduleSize'], description: 'Sibling ordering metric.' },
          sortDir: { type: 'string', enum: ['asc', 'desc'], description: 'Sort direction.' },
          grouping: groupingSchema(),
          granularity: { type: 'string', enum: ['file', 'function'], description: 'Leaf granularity. Function children load lazily for expanded files.' },
          filters: {
            type: 'object',
            additionalProperties: false,
            description: 'View filters for this layer.',
            properties: {
              hideDocuments: { type: 'boolean', description: 'Hide Markdown/text documentation files from the map.' },
            },
          },
          emphasis: {
            type: 'array',
            description: 'Set default-template emphasis. Use null level to clear an entry.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', description: 'Selector.' },
                level: {
                  oneOf: [
                    { type: 'string', enum: ['focus', 'related', 'context'] },
                    { type: 'null', const: null },
                  ],
                  description: 'focus, related, context, or null.',
                },
              },
              required: ['path', 'level'],
            },
          },
          style: {
            type: 'array',
            description: 'Per-selector exact color and/or height factor. Use null to clear one field.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', description: 'Selector.' },
                color: { ...NULLABLE_STRING, description: 'Exact CSS color, or null.' },
                height: { ...NULLABLE_NUMBER, description: 'Height factor (0.25..4), or null.' },
              },
              required: ['path'],
            },
          },
          scores: {
            type: 'array',
            description: 'Per-selector relevance score (0..1) for the current question. Use null to clear. Set mapping.color="score" to display it as a gradient.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', description: 'Selector.' },
                score: { ...NULLABLE_NUMBER, description: '0..1, or null to clear.' },
              },
              required: ['path', 'score'],
            },
          },
          importance: {
            type: 'array',
            description: 'Per-selector architectural importance (0..1), used by the default height mapping. Use null to clear.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', description: 'Selector.' },
                score: { ...NULLABLE_NUMBER, description: '0..1, or null to clear.' },
              },
              required: ['path', 'score'],
            },
          },
          notes: {
            type: 'array',
            description: 'Attach extra information to blocks. The note appears when that block is clicked. Use null text to remove a note. Notes are exact to the selector, not inherited.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', description: 'Selector.' },
                text: { ...NULLABLE_STRING, description: 'Plain-text note (up to 4000 characters), or null to remove.' },
              },
              required: ['path', 'text'],
            },
          },
          settings: settingsSchema(),
          marks: {
            type: 'array',
            description: 'Before an edit, mark expected targets as planned. After the edit, switch them to changed. Use kind null to clear a mark. Marks inherit from directories/groups to leaves.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', description: 'Selector.' },
                kind: {
                  oneOf: [
                    { type: 'string', enum: ['planned', 'changed'] },
                    { type: 'null', const: null },
                  ],
                  description: 'planned, changed, or null.',
                },
              },
              required: ['path', 'kind'],
            },
          },
          clustering: clusteringSchema(),
          hide: { type: 'array', items: { type: 'string' }, description: 'Hide selectors from the map (visual only; files are not deleted).' },
          show: { type: 'array', items: { type: 'string' }, description: 'Restore hidden selectors.' },
          collapse: { type: 'array', items: { type: 'string' }, description: 'Collapse directory/group selectors. Leaf modules start collapsed; collapsing a parent module hides its child modules.' },
          expand: { type: 'array', items: { type: 'string' }, description: 'Expand directory/group selectors to show children, or load functions for a file.' },
          focus: { ...NULLABLE_STRING, description: 'Focus selector, or null.' },
          locked: { type: 'boolean', description: 'Lock or unlock click-based expand/collapse in the map UI.' },
          viewLevel: { type: 'string', enum: ['module', 'file', 'function'], description: 'Default display level indicator. Use the UI level buttons to also reset expansion; this field alone only records the chosen level.' },
        },
      },
    },
    required: ['action'],
  }
}

export function toolDescription() {
  return [
    'Inspect or update the Omphalos map attached to this Session.',
    'It changes only the map presentation state; it never edits source files.',
    'You always write the latest layer. The archive is a user-controlled snapshot; never try to edit it.',
    'The default view shows leaf modules (at most 16 at first organization, with parent modules for related modules); their files stay hidden until a module is expanded. Use grouping with a flat group list and parent ids to change module granularity or to detail a submodule; the earlier 16-leaf limit does not apply to later changes. Leaf modules contain path prefixes, parent modules contain child modules.',
    'Default mappings: area=moduleSize (sqrt(lines × files), leaf areas within 4×), height=importance (your 0..1 judgment), color=module or hotness. Set mapping.color="score" and scores to show a relevance gradient. Set mapping.height="hotness" to use recent commit churn.',
    'When the user asks a question about the project, proactively assign relevance scores 0..1 to the relevant modules and set mapping.color="score", so the map becomes a relevance gradient, unless settings.relevanceColoring is false.',
    'Before editing files, mark the selectors you expect to change with marks kind="planned"; after editing, switch them to kind="changed". Use marks kind=null to clear stale marks. The default planned and changed colors are amber and green; settings can change them or turn changeHighlighting off.',
    'Use importance 0..1 for structural importance; it drives the default height. Parent modules and leaf modules can both receive importance; children inherit when they have no own value.',
    'Use clustering.parts (up to 4 at startup) to define independent project parts such as implementation and tests, and clustering.enabled / clustering.active to show or isolate them. In the clustered view each file belongs to one cluster by its longest matching path prefix; a leaf module may appear in multiple clusters when its files span them, but selection/hover are scoped to the clicked platform. This feature is experimental and off by default.',
    'settings exposes relevanceColoring and changeHighlighting toggles and the planned/changed colors. Use action="toggle-palette" to switch between the default module palette and the previous color scheme. For one-off colors use style.',
    'locked controls whether clicking blocks in the map can expand or collapse them. The UI level buttons reset the map to the default module/file/function display; viewLevel only records the selected default level.',
    'Selectors are repository-relative paths. A directory/group selector applies emphasis, style, score, importance and marks to descendants; notes are exact to the selector. Functions use path#name@line selectors. Group and cluster selectors are group:<id> and cluster:<id>.',
    'Prefer emphasis, score, mapping, and sorting over hide. Hide only when the user explicitly asks to remove or collapse unrelated content from the map.',
  ].join(' ')
}

function fmtNumber(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  if (number >= 1_000_000) return `${(number / 1_000_000).toFixed(1)}m`
  if (number >= 10_000) return `${(number / 1000).toFixed(1)}k`
  return String(Math.round(number))
}

function findNode(node, selector) {
  if (node.selector === selector) return node
  for (const child of node.children) {
    const found = findNode(child, selector)
    if (found) return found
  }
  return undefined
}

function nodeLine(node) {
  const kind = node.children.length > 0 ? `${node.kind}, container` : node.kind
  const bits = [`${node.selector}`, `(${kind})`, `${fmtNumber(node.loc)} LoC`]
  if (node.fileType) bits.push(node.fileType)
  if (node.emphasis) bits.push(node.emphasis)
  if (node.score > 0) bits.push(`relevance ${node.score.toFixed(2)}`)
  if (node.importance > 0) bits.push(`importance ${node.importance.toFixed(2)}`)
  if (node.markKind) bits.push(`mark ${node.markKind}`)
  if (node.isModuleLeaf) bits.push('leaf module')
  if (node.note) bits.push('has note')
  return `- ${bits.join(' · ')}`
}

function layerFacts(layer) {
  const parents = new Set(layer.grouping.groups
    .filter(group => group.parent !== null)
    .map(group => group.parent))
  const leafModules = layer.grouping.groups.filter(group => !parents.has(group.id)).length
  const groups = layer.grouping.mode === 'groups'
    ? `groups:${layer.grouping.groups.length} (leaf modules ${leafModules})`
    : 'groups:directory'
  const clustering = layer.clustering?.enabled === true
    ? `clusters:on (${layer.clustering.active ?? 'all'}; ${layer.clustering.parts.length} parts)`
    : `clusters:off (${layer.clustering?.parts?.length ?? 0} parts)`
  return [
    `mapping area=${layer.mapping.area}, height=${layer.mapping.height}, color=${layer.mapping.color}`,
    `sort=${layer.sort} ${layer.sortDir}`,
    `granularity=${layer.granularity}`,
    `viewLevel=${layer.viewLevel}`,
    `locked=${layer.locked === true}`,
    groups,
    `hidden=${layer.hidden.length}`,
    `notes=${Object.keys(layer.notes ?? {}).length}`,
    `importance=${Object.keys(layer.importance ?? {}).length}`,
    `marks=${Object.keys(layer.marks ?? {}).length}`,
    `hideDocuments=${layer.filters?.hideDocuments === true}`,
    `relevanceColoring=${layer.settings?.relevanceColoring !== false}`,
    `changeHighlighting=${layer.settings?.changeHighlighting !== false}`,
    `plannedColor=${layer.settings?.plannedColor ?? ''}`,
    `changedColor=${layer.settings?.changedColor ?? ''}`,
    clustering,
    `palette=${layer.palette?.mode ?? 'default'}${layer.palette?.previous ? ' (previous available)' : ''}`,
  ].join('; ')
}

export function formatInspect(info) {
  const { state, view, path } = info
  const payload = view
  const layer = payload.layer
  const lines = []
  lines.push(`Omphalos · displayed view ${state.activeLayer}`)
  lines.push(`working directory: ${payload.cwd}`)
  lines.push(`organization: ${payload.organization?.status ?? 'unknown'}`)
  lines.push(`inspected layer: ${layerFacts(layer)}`)
  if (layer.clustering?.parts?.length > 0) {
    lines.push(`clusters: ${layer.clustering.parts.map(part => `${part.id}=${part.label}`).join(', ')}`)
  }
  lines.push(`visible: ${payload.stats.visibleFiles} files, ${fmtNumber(payload.stats.visibleLoc)} LoC, ${payload.stats.visibleFunctions} functions`)
  if (layer.focus) lines.push(`focus: ${layer.focus}`)
  lines.push('Selectors are repo-relative paths. Directory/group selectors inherit to leaves. Function selectors are path#name@line. Leaf modules stay collapsed by default; expand a group to show its files, then expand a file in function granularity to show functions.')
  if (path !== undefined && path !== '') {
    const node = findNode(payload.tree, path)
    if (node === undefined) {
      lines.push(`selector not found in the current layer: ${path}`)
    } else {
      lines.push(`node: ${node.selector} (${node.kind}, ${fmtNumber(node.loc)} LoC)`)
      if (node.note) lines.push(`note: ${node.note}`)
      if (node.isModuleLeaf) lines.push('this is a leaf module')
      if (node.markKind) lines.push(`mark: ${node.markKind} (${node.markColor})`)
      if (node.children.length === 0) {
        lines.push('No visible children (leaf, collapsed, or not expanded yet).')
      } else {
        lines.push('children:')
        for (const child of node.children.slice(0, 60)) lines.push(nodeLine(child))
        if (node.children.length > 60) lines.push(`- ... ${node.children.length - 60} more`)
      }
    }
  } else {
    lines.push('top level:')
    for (const child of payload.tree.children.slice(0, 40)) lines.push(nodeLine(child))
    if (payload.tree.children.length > 40) lines.push(`- ... ${payload.tree.children.length - 40} more`)
  }
  if (payload.hiddenItems.length > 0) {
    lines.push(`hidden: ${payload.hiddenItems.slice(0, 20).map(item => item.selector).join(', ')}${payload.hiddenItems.length > 20 ? ' ...' : ''}`)
  }
  return lines.join('\n')
}

export function formatUpdate(payload, target, active) {
  const layer = payload.layers?.[target]
  const facts = layer
    ? `mapping area=${layer.mapping.area}, height=${layer.mapping.height}, color=${layer.mapping.color}; sort=${layer.sort} ${layer.sortDir}; granularity=${layer.granularity}; viewLevel=${layer.viewLevel}; locked=${layer.locked === true}; grouping=${layer.grouping.mode} (${layer.grouping.groupCount} groups, ${layer.grouping.leafModules} leaf modules); hidden=${layer.hidden}; notes=${layer.notes}; importance=${layer.importance}; marks=${layer.marks}; hideDocuments=${layer.filters?.hideDocuments === true}; clusters=${layer.clustering?.enabled === true ? 'on' : 'off'}`
    : ''
  const viewText = active
    ? 'now displayed'
    : `active view remains ${payload.activeLayer}`
  return [
    `Omphalos updated · ${target} layer (${viewText})`,
    facts,
    `visible: ${payload.stats.visibleFiles} files, ${fmtNumber(payload.stats.visibleLoc)} LoC, ${payload.stats.visibleFunctions} functions`,
  ].join('\n')
}

export function formatPalette(payload) {
  const layer = payload.layers?.latest
  const mode = layer?.palette?.mode ?? 'default'
  const previous = layer?.palette?.hasPrevious === true ? 'a previous color scheme is available' : 'no previous color scheme is available'
  return `Omphalos palette toggled · latest layer now uses the ${mode === 'default' ? 'default module palette' : 'previous color scheme'}; ${previous}; active view ${payload.activeLayer}.`
}

export function createOmphalosTool(service, ctx) {
  return {
    name: 'omphalos',
    description: toolDescription(),
    parameters: toolParameters(),
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          okay: { type: 'boolean' },
          summary: { type: 'string' },
        },
        required: ['okay', 'summary'],
      },
      render: (_args, value) => [{ type: 'text', text: value.summary }],
    },
    presentCall: args => {
      const action = isRecord(args) && args.action === 'inspect'
        ? 'Inspect Omphalos'
        : isRecord(args) && args.action === 'toggle-palette'
          ? 'Toggle Omphalos palette'
          : 'Update Omphalos'
      const actionKind = isRecord(args) && args.action === 'inspect' ? 'read' : 'edit'
      return {
        card: 'generic',
        title: action,
        kind: actionKind,
        rawInput: isRecord(args) && isRecord(args.patch) ? Object.keys(args.patch).join(', ') : undefined,
      }
    },
    async execute(args, exec) {
      if (!isRecord(args)) throw new Error('omphalos expects an object')
      if (exec.agent === undefined) throw new Error('omphalos requires an Agent Session')
      const sessionId = exec.agent.session.id
      if (ctx?.workingDirectory !== undefined) {
        const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal)
        await service.noteWorkingDirectory(sessionId, cwd)
      }
      if (!['inspect', 'update', 'toggle-palette'].includes(args.action)) {
        throw new Error('action must be inspect, update, or toggle-palette')
      }
      if (args.action === 'inspect' && args.path !== undefined && typeof args.path !== 'string') {
        throw new Error('path must be a string')
      }
      if (args.action === 'inspect') {
        const info = await service.inspect(sessionId, { path: args.path, layer: 'latest' })
        return { okay: true, summary: formatInspect(info) }
      }
      if (args.action === 'toggle-palette') {
        const payload = await service.togglePalette(sessionId, 'latest')
        return { okay: true, summary: formatPalette(payload) }
      }
      if (!isRecord(args.patch)) throw new Error('update requires a patch object')
      const payload = await service.apply(sessionId, {
        layer: 'latest',
        patch: args.patch,
        activate: args.activate === true,
      })
      return { okay: true, summary: formatUpdate(payload, 'latest', args.activate === true) }
    },
  }
}

export function createToolRegistration(service, ctx) {
  const when = async context => {
    const sessionId = context?.agent?.session?.id
    if (typeof sessionId !== 'string') return false
    return service.isAttached(sessionId)
  }
  return { tool: createOmphalosTool(service, ctx), when }
}
