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
    description: 'Choose which properties drive the map. Defaults: area=loc, height=functions, color=fileType. score is the model/user-defined relevance value (0..1); functions is the per-file function count parsed by ctags.',
    properties: {
      area: { type: 'string', enum: ['loc', 'bytes', 'score'], description: 'Area weight.' },
      height: { type: 'string', enum: ['loc', 'bytes', 'score', 'functions'], description: 'Cuboid height. functions uses the per-file function count parsed by ctags.' },
      color: { type: 'string', enum: ['fileType', 'loc', 'bytes', 'score', 'module'], description: 'Cuboid color.' },
    },
  }
}

function groupingSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    description: 'How to group files. directory keeps the working-directory tree; groups replaces the top level with named module groups. Group paths are repo-relative directory/file prefixes; unmatched files go to an Other group.',
    properties: {
      mode: { type: 'string', enum: ['directory', 'groups'], description: 'directory or groups.' },
      groups: {
        type: 'array',
        description: 'Top-level modules for groups mode.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', description: 'Optional stable id; generated when omitted.' },
            label: { type: 'string', description: 'Display label.' },
            paths: {
              type: 'array',
              items: { type: 'string' },
              description: 'Repo-relative file or directory paths included in this group.',
            },
          },
          required: ['label', 'paths'],
        },
      },
    },
    required: ['mode'],
  }
}

export function toolParameters() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      action: {
        type: 'string',
        enum: ['inspect', 'update'],
        description: 'inspect returns a compact overview and optionally drills into one selector. update applies patch to a layer.',
      },
      layer: {
        type: 'string',
        enum: ['auto', 'manual'],
        description: 'Layer to update. Defaults to auto. Use manual (with activate=true) for explicit user styling instructions.',
      },
      activate: {
        type: 'boolean',
        description: 'When true, switch the displayed layer to the updated layer.',
      },
      path: {
        type: 'string',
        description: 'Inspect-only selector: repo-relative file/directory path or group:<id>. Omit for a top-level overview.',
      },
      patch: {
        type: 'object',
        additionalProperties: false,
        description: 'Changes to apply. Only supplied fields change. Directory/group target selections inherit down to their leaf cells.',
        properties: {
          mapping: mappingSchema(),
          sort: { type: 'string', enum: ['loc', 'bytes', 'score', 'name'], description: 'Sibling ordering metric.' },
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
            description: 'Per-selector relevance score (0..1), used when mapping area/height/color or sorting by score. Use null to clear.',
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
          hide: { type: 'array', items: { type: 'string' }, description: 'Hide selectors from the map (visual only; files are not deleted).' },
          show: { type: 'array', items: { type: 'string' }, description: 'Restore hidden selectors.' },
          collapse: { type: 'array', items: { type: 'string' }, description: 'Collapse directory/group selectors, or collapse a file in function mode.' },
          expand: { type: 'array', items: { type: 'string' }, description: 'Expand directory/group selectors, or load functions for a file.' },
          focus: { ...NULLABLE_STRING, description: 'Focus selector, or null.' },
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
    'Use action=update with patch for semantic changes; use layer=auto for unprompted relevance/change annotations, and layer=manual with activate=true when the user explicitly asks how the map should look.',
    'Selectors are repository-relative paths. A directory/group selector applies emphasis, style, and score to its descendant leaf cells; functions use path#name@line selectors. Notes are exact to a selector.',
    'Scores are 0..1 and can encode any model-chosen criterion; mapping area/height/color and sort can reference score. Height can also reference functions (the per-file function count parsed by ctags). The initial display is directory-grouped, area=loc, height=functions, color=fileType.',
    'Use notes to attach short, useful explanations or orientation to a block; the user sees them after clicking that block.',
    'filters.hideDocuments hides Markdown/text documentation files from the layer whose filter is changed.',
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
  if (node.score > 0 && node.kind !== 'dir' && node.kind !== 'group') bits.push(`score ${node.score.toFixed(2)}`)
  if (node.note) bits.push('has note')
  return `- ${bits.join(' · ')}`
}

function layerFacts(layer) {
  const groups = layer.grouping.mode === 'groups'
    ? `groups:${layer.grouping.groups.map(group => `group:${group.id}=${group.label}`).join(', ') || '(none)'}`
    : 'groups:directory'
  return [
    `mapping area=${layer.mapping.area}, height=${layer.mapping.height}, color=${layer.mapping.color}`,
    `sort=${layer.sort} ${layer.sortDir}`,
    `granularity=${layer.granularity}`,
    groups,
    `hidden=${layer.hidden.length}`,
    `notes=${Object.keys(layer.notes ?? {}).length}`,
    `hideDocuments=${layer.filters?.hideDocuments === true}`,
  ].join('; ')
}

export function formatInspect(info) {
  const { state, view, path } = info
  const payload = view
  const layer = payload.layer
  const lines = []
  lines.push(`Omphalos · active layer ${state.activeLayer}`)
  lines.push(`working directory: ${payload.cwd}`)
  lines.push(`layer: ${layerFacts(layer)}`)
  lines.push(`visible: ${payload.stats.visibleFiles} files, ${fmtNumber(payload.stats.visibleLoc)} LoC, ${payload.stats.visibleFunctions} functions`)
  if (layer.focus) lines.push(`focus: ${layer.focus}`)
  lines.push('Selectors are repo-relative paths. Directory/group selectors inherit to leaves. Function selectors are path#name@line.')
  if (path !== undefined && path !== '') {
    const node = findNode(payload.tree, path)
    if (node === undefined) {
      lines.push(`selector not found in the current layer: ${path}`)
    } else {
      lines.push(`node: ${node.selector} (${node.kind}, ${fmtNumber(node.loc)} LoC)`)
      if (node.note) lines.push(`note: ${node.note}`)
      if (node.children.length === 0) {
        lines.push('No visible children (leaf or not expanded yet).')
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
    ? `mapping area=${layer.mapping.area}, height=${layer.mapping.height}, color=${layer.mapping.color}; sort=${layer.sort} ${layer.sortDir}; granularity=${layer.granularity}; grouping=${layer.grouping.mode}; hidden=${layer.hidden}; notes=${layer.notes}; hideDocuments=${layer.filters?.hideDocuments === true}`
    : ''
  return [
    `Omphalos updated · ${target} layer${active ? ' (now active)' : ` (active layer remains ${payload.activeLayer})`}`,
    facts,
    `visible: ${payload.stats.visibleFiles} files, ${fmtNumber(payload.stats.visibleLoc)} LoC, ${payload.stats.visibleFunctions} functions`,
  ].join('\n')
}

export function createOmphalosTool(service, ctx) {
  return {
    name: 'omphalos_baseline',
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
      const action = isRecord(args) && args.action === 'inspect' ? 'Inspect Omphalos' : 'Update Omphalos'
      const actionKind = isRecord(args) && args.action === 'inspect' ? 'read' : 'edit'
      return {
        card: 'generic',
        title: action,
        kind: actionKind,
        rawInput: isRecord(args) && isRecord(args.patch) ? Object.keys(args.patch).join(', ') : undefined,
      }
    },
    async execute(args, exec) {
      if (!isRecord(args)) throw new Error('omphalos_baseline expects an object')
      if (exec.agent === undefined) throw new Error('omphalos_baseline requires an Agent Session')
      const sessionId = exec.agent.session.id
      if (ctx?.workingDirectory !== undefined) {
        const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal)
        await service.noteWorkingDirectory(sessionId, cwd)
      }
      if (args.action !== 'inspect' && args.action !== 'update') throw new Error('action must be inspect or update')
      if (args.action === 'inspect' && args.path !== undefined && typeof args.path !== 'string') {
        throw new Error('path must be a string')
      }
      if (args.action === 'inspect') {
        const info = await service.inspect(sessionId, { path: args.path })
        return { okay: true, summary: formatInspect(info) }
      }
      if (!isRecord(args.patch)) throw new Error('update requires a patch object')
      const target = args.layer === 'manual' ? 'manual' : 'auto'
      if (args.layer !== undefined && args.layer !== 'auto' && args.layer !== 'manual') {
        throw new Error('layer must be auto or manual')
      }
      const payload = await service.apply(sessionId, {
        layer: target,
        patch: args.patch,
        activate: args.activate === true,
      })
      return { okay: true, summary: formatUpdate(payload, target, args.activate === true) }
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
