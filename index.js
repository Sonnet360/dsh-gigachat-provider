/**
 * dsh-gigachat-provider — host half.
 *
 * Runs a tiny OpenAI-compatible gateway on 127.0.0.1 for GigaChat (Sber).
 * GigaChat needs a short-lived OAuth access token (30 min) and its hosts are
 * signed by the Russian Trusted Root CA, so the gateway:
 *   1. fetches and refreshes the token in the background, and
 *   2. talks to GigaChat over TLS for the local machine only.
 *
 * Point any OpenAI-compatible provider in DSH at http://127.0.0.1:<port>/v1
 * with the API key "local" — the gateway injects the real Bearer token.
 */

import http from 'node:http'
import https from 'node:https'

export const name = 'gigachat-provider'
export const inject = []

const DEFAULTS = {
  proxyPort: 17801,
  host: '127.0.0.1',
  tokenUrl: 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth',
  apiBaseUrl: 'https://gigachat.devices.sberbank.ru/api/v1',
  scope: 'GIGACHAT_API_PERS',
  clientId: '',
  clientSecret: '',
  models: [
    { id: 'GigaChat', name: 'GigaChat (Sber)' },
    { id: 'GigaChat-Pro', name: 'GigaChat Pro' },
    { id: 'GigaChat-Max', name: 'GigaChat Max' },
  ],
}

/** GigaChat hosts are chained to the Russian Trusted Root CA. */
const insecureAgent = new https.Agent({ rejectUnauthorized: false, keepAlive: true })

function joinUrl(base, path) {
  return String(base).replace(/\/+$/, '') + path
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  })
  res.end(payload)
}

export function apply(ctx, rawConfig = {}) {
  const config = { ...DEFAULTS, ...(rawConfig || {}) }
  const clientId = String(config.clientId || process.env.GIGACHAT_CLIENT_ID || '').trim()
  const clientSecret = String(config.clientSecret || process.env.GIGACHAT_CLIENT_SECRET || '').trim()

  const logger = (ctx && typeof ctx.logger === 'object' && ctx.logger) || console
  const log = (...args) => {
    try {
      logger.info ? logger.info('[gigachat]', ...args) : console.log('[gigachat]', ...args)
    } catch {}
  }
  const warn = (...args) => {
    try {
      logger.warn ? logger.warn('[gigachat]', ...args) : console.warn('[gigachat]', ...args)
    } catch {}
  }

  let token = ''
  let tokenExpiry = 0
  let refreshTimer = null
  let lastError = ''

  async function fetchToken() {
    if (!clientId || !clientSecret) {
      throw new Error('GigaChat credentials are not configured (GIGACHAT_CLIENT_ID / GIGACHAT_CLIENT_SECRET)')
    }
    const body = new URLSearchParams({ scope: config.scope }).toString()
    const headers = {
      authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      rquid: crypto.randomUUID(),
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
      'content-length': Buffer.byteLength(body),
    }
    const response = await requestJson(config.tokenUrl, { method: 'POST', headers, body })
    const accessToken = response && (response.access_token || response.accessToken)
    if (!accessToken) throw new Error('GigaChat OAuth response has no access_token')
    token = accessToken
    tokenExpiry = Number(response.exp) || Date.now() + 25 * 60 * 1000
    lastError = ''
    return token
  }

  function requestJson(url, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const target = new URL(url)
      const transport = target.protocol === 'http:' ? http : https
      const request = transport.request(
        { ...pick(target), method, headers, agent: target.protocol === 'https:' ? insecureAgent : undefined, timeout: 60000 },
        (response) => {
          const chunks = []
          response.on('data', (chunk) => chunks.push(chunk))
          response.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8')
            if (response.statusCode >= 400) {
              reject(new Error(`HTTP ${response.statusCode}: ${text.slice(0, 400)}`))
              return
            }
            try {
              resolve(text ? JSON.parse(text) : {})
            } catch {
              reject(new Error('invalid JSON from GigaChat: ' + text.slice(0, 200)))
            }
          })
        },
      )
      request.on('timeout', () => request.destroy(new Error('GigaChat request timed out')))
      request.on('error', reject)
      if (body) request.write(body)
      request.end()
    })
  }

  async function currentToken() {
    if (token && Date.now() < tokenExpiry - 60000) return token
    return fetchToken()
  }

  async function refreshLoop() {
    try {
      await fetchToken()
      log('token refreshed, expires', new Date(tokenExpiry).toISOString())
    } catch (error) {
      lastError = String(error && error.message ? error.message : error)
      warn('token refresh failed:', lastError)
    }
    const delay = token && tokenExpiry > Date.now() ? Math.max(60000, tokenExpiry - Date.now() - 5 * 60000) : 60000
    refreshTimer = setTimeout(refreshLoop, delay)
    if (refreshTimer.unref) refreshTimer.unref()
  }

  async function proxyChat(req, res, body) {
    let bearer
    try {
      bearer = await currentToken()
    } catch (error) {
      lastError = String(error.message)
      sendJson(res, 503, { error: { message: 'GigaChat is not ready: ' + lastError, type: 'gigachat_auth' } })
      return
    }

    const payload = JSON.parse(body || '{}')
    const model = String(payload.model || 'GigaChat')
    // GigaChat exposes an OpenAI-compatible chat endpoint.
    const target = joinUrl(config.apiBaseUrl, '/chat/completions')

    const out = https.request(
      { ...pick(new URL(target)), method: 'POST', agent: insecureAgent, timeout: 300000,
        headers: {
          authorization: 'Bearer ' + bearer,
          'content-type': 'application/json',
          accept: payload.stream ? 'text/event-stream' : 'application/json',
          'content-length': Buffer.byteLength(JSON.stringify({ ...payload, model })),
        } },
      (upstream) => {
        const streaming = upstream.headers['content-type']?.includes('event-stream') || payload.stream
        res.writeHead(upstream.statusCode || 200, {
          'content-type': upstream.headers['content-type'] || (streaming ? 'text/event-stream' : 'application/json'),
          'cache-control': 'no-cache',
          connection: streaming ? 'keep-alive' : 'close',
        })
        upstream.pipe(res)
      },
    )
    out.on('timeout', () => out.destroy(new Error('GigaChat upstream timed out')))
    out.on('error', (error) => {
      warn('chat request failed:', error.message)
      if (!res.headersSent) sendJson(res, 502, { error: { message: error.message, type: 'gigachat_upstream' } })
      else res.end()
    })
    out.write(JSON.stringify({ ...payload, model }))
    out.end()
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost')
    if (req.method === 'OPTIONS') return sendJson(res, 204, {})

    if (url.pathname === '/health' || url.pathname === '/gigachat/health') {
      return sendJson(res, 200, {
        ok: Boolean(token) && Date.now() < tokenExpiry,
        expiresAt: tokenExpiry ? new Date(tokenExpiry).toISOString() : null,
        configured: Boolean(clientId && clientSecret),
        error: lastError || null,
        models: config.models.map((model) => model.id),
      })
    }

    if (url.pathname === '/v1/models') {
      return sendJson(res, 200, {
        object: 'list',
        data: config.models.map((model) => ({
          id: model.id,
          name: model.name || model.id,
          object: 'model',
          owned_by: 'gigachat',
        })),
      })
    }

    if (url.pathname === '/v1/chat/completions' && req.method === 'POST') {
      const chunks = []
      req.on('data', (chunk) => chunks.push(chunk))
      req.on('end', () => {
        proxyChat(req, res, Buffer.concat(chunks).toString('utf8')).catch((error) => {
          if (!res.headersSent) sendJson(res, 500, { error: { message: String(error.message), type: 'gigachat_proxy' } })
        })
      })
      return undefined
    }

    sendJson(res, 404, { error: { message: 'not found', type: 'invalid_request_error' } })
    return undefined
  })

  server.on('error', (error) => warn('gateway server error:', error.message))

  return new Promise((resolve) => {
    server.listen(config.proxyPort, config.host, () => {
      log(`OpenAI-compatible gateway listening on http://${config.host}:${config.proxyPort}/v1`)
      if (clientId && clientSecret) void refreshLoop()
      else warn('no GigaChat client id/secret: set GIGACHAT_CLIENT_ID and GIGACHAT_CLIENT_SECRET, then restart')
      resolve()
    })

    if (ctx && typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        if (refreshTimer) clearTimeout(refreshTimer)
        server.close()
      })
    }
  })
}

function pick(url) {
  return {
    protocol: url.protocol,
    hostname: url.hostname,
    port: url.port || (url.protocol === 'https:' ? 443 : 80),
    path: url.pathname + url.search,
  }
}
