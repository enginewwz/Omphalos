const API_PREFIX = '/omphalos/api'
const MAX_BODY = 512 * 1024

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('request body must be a JSON object')
  return parsed
}

function send(response, status, body) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(body))
}

function sessionIdOf(value) {
  if (typeof value !== 'string' || value === '') throw new Error('sessionId is required')
  return value
}

export function registerApi(webServer, service, logger = console, options = {}) {
  return webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://localhost')
        const path = url.pathname.slice(API_PREFIX.length) || '/'
        const method = request.method ?? 'GET'
        if (method === 'GET' && path === '/view') {
          const sessionId = sessionIdOf(url.searchParams.get('sessionId'))
          return send(response, 200, await service.view(sessionId))
        }
        if (method === 'POST' && path === '/attach') {
          const body = await readJson(request)
          return send(response, 200, await service.attach(sessionIdOf(body.sessionId)))
        }
        if (method === 'POST' && path === '/apply') {
          const body = await readJson(request)
          if (body.patch === undefined) body.patch = {}
          return send(response, 200, await service.apply(sessionIdOf(body.sessionId), {
            layer: body.layer,
            patch: body.patch,
            activate: body.activate === true,
          }))
        }
        if (method === 'POST' && path === '/save') {
          const body = await readJson(request)
          return send(response, 200, await service.saveArchive(sessionIdOf(body.sessionId)))
        }
        if (method === 'POST' && path === '/restore') {
          const body = await readJson(request)
          return send(response, 200, await service.restoreArchive(sessionIdOf(body.sessionId)))
        }
        if (method === 'POST' && path === '/palette') {
          const body = await readJson(request)
          return send(response, 200, await service.togglePalette(sessionIdOf(body.sessionId), body.layer))
        }
        if (method === 'POST' && path === '/organize') {
          const body = await readJson(request)
          return send(response, 200, await service.organize(sessionIdOf(body.sessionId), {
            force: body.force === true,
          }))
        }
        if (method === 'POST' && path === '/level') {
          const body = await readJson(request)
          return send(response, 200, await service.setViewLevel(sessionIdOf(body.sessionId), body.level))
        }
        if (method === 'POST' && path === '/detach') {
          const body = await readJson(request)
          return send(response, 200, await service.detach(sessionIdOf(body.sessionId)))
        }
        if (method === 'POST' && path === '/refresh') {
          const body = await readJson(request)
          return send(response, 200, await service.refresh(sessionIdOf(body.sessionId)))
        }
        if (method === 'POST' && path === '/describe') {
          const body = await readJson(request)
          if (typeof options.describe !== 'function') {
            throw new Error('description generation is unavailable in this profile')
          }
          if (typeof body.selector !== 'string' || body.selector.trim() === '') {
            throw new Error('selector is required')
          }
          return send(response, 200, await options.describe({
            sessionId: sessionIdOf(body.sessionId),
            selector: body.selector,
            locale: typeof body.locale === 'string' ? body.locale : 'en',
          }))
        }
        send(response, 404, { error: `unknown endpoint: ${method} ${path}` })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        logger.warn?.('omphalos api: %s', message)
        send(response, 400, { error: message })
      }
    },
  })
}
