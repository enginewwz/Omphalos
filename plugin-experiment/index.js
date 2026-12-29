import { registerApi } from './api.js'

export const name = 'omphalos-experiment'
export const inject = ['loader']

export function apply(ctx) {
  ctx.inject(['webServer'], scope => {
    scope.effect(
      () => registerApi(scope.webServer, ctx.loader, scope.logger),
      'omphalos-experiment: api',
    )
  })
}
