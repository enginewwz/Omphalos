import { homedir } from 'node:os'
import { join } from 'node:path'
import { registerApi } from './host/api.js'
import { generateScopeDescription } from './host/describe.js'
import { MapService } from './host/service.js'
import { createToolRegistration } from './host/tool.js'

export const name = 'vibe-map-baseline'
export const inject = ['tools', 'systemPrompt', 'sessionQuery', 'workingDirectory']

const PROMPT = `## Vibe Map
A Vibe Map is attached to this session (active layer: {{layer}}). It is a presentation-only view; do not use it to edit files. Use the \`vibe_map_baseline\` tool to keep it aligned with the user's work.

- Proactively mark what matters in the \`auto\` layer (omit \`activate\`).
- When the user explicitly asks how the map should look, update the \`manual\` layer and set \`activate: true\`. Obey an exact color or height when given; otherwise rely on the default \`emphasis\` templates.
- Before editing files, mark the files you expect to change. After editing, update their emphasis or score.
- The model decides the relevance criterion: assign scores 0..1 and use \`mapping.height: "score"\`, \`mapping.color: "score"\`, or \`sort: "score"\` when a ranking is useful. Use \`grouping\` or \`mapping\` when the user asks for a module view or a different visual measure.
- When the user asks for background on a block, or a short orientation note would help, add a concise \`notes\` entry. The note appears when the user clicks that block.
- Prefer emphasis, style, scores, mapping, and sorting. Hide branches only when the user explicitly asks to remove unrelated content from the map.
- Use \`filters.hideDocuments\` when the user wants to focus the map on code rather than documentation files.
- Use \`vibe_map_baseline\` with \`action: "inspect"\` when you need the current mapping or node selectors. The initial height maps to function count; change it only when the user asks or a different measure is clearly better.`

function promptText(service, context) {
  const sessionId = context?.agent?.session?.id
  if (typeof sessionId !== 'string') return ''
  const state = service.readStateSync(sessionId)
  if (state?.attached !== true) return ''
  return PROMPT.replace('{{layer}}', state.activeLayer)
}

export function apply(ctx) {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const service = new MapService({
    home,
    sessionQuery: ctx.sessionQuery,
    logger: ctx.logger,
  })

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'vibe-map-baseline:guidance',
    order: 9100,
    interpolate: false,
    text: context => promptText(service, context),
  }), 'vibe-map-baseline: prompt guidance')

  const registration = createToolRegistration(service, ctx)
  ctx.effect(() => ctx.tools.register(registration.tool, { when: registration.when }), 'vibe-map-baseline: tool')

  let describeScope = null
  ctx.inject(['llm', 'agents'], scope => {
    const handler = ({ sessionId, selector, locale }) => {
      const agent = scope.agents.get(sessionId)
      return generateScopeDescription({
        service,
        sessionId,
        selector,
        locale,
        selection: agent?.model?.current?.(),
        stream: options => scope.llm.stream(options),
        logger: scope.logger,
      })
    }
    describeScope = handler
    scope.effect(() => () => {
      if (describeScope === handler) describeScope = null
    }, 'vibe-map-baseline: describe')
  })

  ctx.inject(['webServer'], scope => {
    scope.effect(() => registerApi(scope.webServer, service, scope.logger, {
      describe: args => {
        if (describeScope === null) throw new Error('description generation is unavailable in this profile')
        return describeScope(args)
      },
    }), 'vibe-map-baseline: api')
  })

  ctx.effect(() => ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/end') {
      service.markDirty(session.id)
    } else if (event.type === 'working-directory/change' && typeof event.data?.cwd === 'string') {
      service.noteWorkingDirectory(session.id, event.data.cwd).catch(error => {
        ctx.logger.warn?.('vibe-map-baseline: working directory update failed: %s', error instanceof Error ? error.message : String(error))
      })
    }
  }), 'vibe-map-baseline: session events')

  ctx.logger.info?.('vibe-map-baseline: ready (%s)', join(home, 'vibe-map-baseline'))
}
