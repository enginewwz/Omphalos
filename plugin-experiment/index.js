import { registerApi } from './api.js'

export const name = 'vibe-map-experiment'
export const inject = ['loader']

export function apply(ctx) {
  ctx.inject(['webServer'], scope => {
    scope.effect(
      () => registerApi(scope.webServer, ctx.loader, scope.logger),
      'vibe-map-experiment: api',
    )
  })
}
