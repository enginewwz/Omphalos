import { homedir } from 'node:os'
import { join } from 'node:path'
import { registerApi } from './host/api.js'
import { generateScopeDescription } from './host/describe.js'
import { generateOrganization } from './host/organize.js'
import { MapService } from './host/service.js'
import { createToolRegistration } from './host/tool.js'

export const name = 'vibe-map'
export const inject = ['tools', 'systemPrompt', 'sessionQuery', 'workingDirectory']

const PROMPT = `## Vibe Map
A Vibe Map is attached to this session (displayed view: {{view}}). It is a presentation-only view; do not use it to edit files. Use the \`vibe_map\` tool to keep it aligned with the user's work.
- You write the \`latest\` layer only; \`archive\` is a user-controlled snapshot. Pass \`activate: true\` when an update should also switch the display to Latest.
- User messages may contain bracketed Vibe Map references such as \`[Vibe Map module "Client UI" | selector: "group:client_ui"]\`. The type (module, file, function, folder, or cluster) and the selector identify the map object the user is asking about; use that selector when inspecting or updating the map.
- Default view: leaf modules of the project (the first automatic partition has at most 16 leaf modules, grouped under parent modules when related). Leaf modules start collapsed, so their files are hidden until a module is expanded. Use \`grouping\` with a flat group list and \`parent\` ids to change granularity or to detail a submodule; after the first partition there is no 16-leaf limit. Leaf modules contain repo-relative path prefixes; parent modules contain child modules and no paths.
- Default mappings: area = \`moduleSize\` (sqrt(lines × files); displayed leaf-module areas stay within 4×), height = \`importance\` (your 0..1 architectural judgment), color = \`module\` or, on a git repository, \`hotness\` (recent commit churn). \`importance\` drives height; \`scores\` are relevance to the current question. Use \`mapping\` or \`sort\` when the user asks for another measure.
- When the user asks a question about the project, proactively assign relevance scores 0..1 to the relevant modules and set \`mapping.color: "score"\`, so the map becomes a relevance gradient. This proactive behavior is currently {{relevance}}. Keep area and height stable unless asked. Use \`mapping.height: "hotness"\` for commit churn and \`mapping.color: "module"\` for the default module palette.
- Before editing files, mark the selectors you expect to change with \`marks\` kind \`planned\`; after editing, switch them to \`changed\`. Use kind \`null\` to clear stale marks. This behavior is currently {{change}}; planned/changed colors are {{planned}} / {{changed}}. Two different highlight colors are expected.
- To show files inside a leaf module, expand its \`group:<id>\` selector (collapse it again to hide them). Function cells still require \`granularity: "function"\` and expanding a file. Use \`focus\`, \`style\` (exact colors/heights), \`emphasis\`, and \`notes\` for ordinary styling; use \`style\` when the user names an exact color or height.
- \`settings\` can turn \`relevanceColoring\` or \`changeHighlighting\` off and change \`plannedColor\`/\`changedColor\`. When the user asks to disable or restyle these behaviors, update \`settings\` instead of changing the stored data.\n- The experimental cluster view uses \`clustering.parts\` (up to 4 independent parts at startup, e.g. implementation vs tests), \`clustering.enabled\`, and \`clustering.active\`. It is off by default; turn it on only when the user asks.
- Use \`action: "toggle-palette"\` when the user asks for the default palette or the previous palette. It switches the latest layer between the default module palette and the previous color scheme.
- Use \`action: "inspect"\` when you need the current mapping, selectors, importance, marks, settings, or cluster state.
- Prefer emphasis, scores, mapping, and sorting over hide. Hide branches only when the user explicitly asks to remove unrelated content from the map.`

function promptText(service, context) {
  const sessionId = context?.agent?.session?.id
  if (typeof sessionId !== 'string') return ''
  const state = service.readStateSync(sessionId)
  if (state?.attached !== true) return ''
  const settings = state.layers.latest.settings ?? {}
  return PROMPT
    .replaceAll('{{view}}', state.activeLayer)
    .replaceAll('{{relevance}}', settings.relevanceColoring === false ? 'disabled' : 'enabled')
    .replaceAll('{{change}}', settings.changeHighlighting === false ? 'disabled' : 'enabled')
    .replaceAll('{{planned}}', settings.plannedColor ?? '#f59e0b')
    .replaceAll('{{changed}}', settings.changedColor ?? '#22c55e')
}

export function apply(ctx, config = {}) {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  const service = new MapService({
    home,
    sessionQuery: ctx.sessionQuery,
    logger: ctx.logger,
    isolateSessions: config?.isolateSessions === true,
  })
  if (service.isolateSessions) {
    ctx.logger.info?.('vibe-map: per-session organization isolation enabled')
  }

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'vibe-map:guidance',
    order: 9100,
    interpolate: false,
    text: context => promptText(service, context),
  }), 'vibe-map: prompt guidance')

  const registration = createToolRegistration(service, ctx)
  ctx.effect(() => ctx.tools.register(registration.tool, { when: registration.when }), 'vibe-map: tool')

  let describeScope = null
  ctx.inject(['llm', 'agents'], scope => {
    const describe = ({ sessionId, selector, locale }) => {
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
    const organize = ({ sessionId, base }) => {
      const agent = scope.agents.get(sessionId)
      return generateOrganization({
        sessionId,
        base,
        selection: agent?.model?.current?.(),
        stream: options => scope.llm.stream(options),
        logger: scope.logger,
      })
    }
    describeScope = describe
    service.setOrganizer(organize)
    scope.effect(() => () => {
      if (describeScope === describe) describeScope = null
      if (service.organizer === organize) service.setOrganizer(null)
    }, 'vibe-map: model helpers')
  })

  ctx.inject(['webServer'], scope => {
    scope.effect(() => registerApi(scope.webServer, service, scope.logger, {
      describe: args => {
        if (describeScope === null) throw new Error('description generation is unavailable in this profile')
        return describeScope(args)
      },
    }), 'vibe-map: api')
  })

  ctx.effect(() => ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/end') {
      service.markDirty(session.id)
    } else if (event.type === 'working-directory/change' && typeof event.data?.cwd === 'string') {
      service.noteWorkingDirectory(session.id, event.data.cwd).catch(error => {
        ctx.logger.warn?.('vibe-map: working directory update failed: %s', error instanceof Error ? error.message : String(error))
      })
    }
  }), 'vibe-map: session events')

  ctx.logger.info?.('vibe-map: ready (%s)', join(home, 'vibe-map'))
}
