// Smoke test for the host half: boots the gateway on a spare port and checks
// the OpenAI-compatible surface without any GigaChat credentials.
import { apply } from '../index.js'

const port = 17899
let dispose = null
const ctx = {
  effect(fn) {
    dispose = fn()
  },
}

await apply(ctx, { proxyPort: port })

const base = `http://127.0.0.1:${port}`
const health = await fetch(`${base}/health`).then((r) => r.json())
console.log('health:', JSON.stringify(health))

const models = await fetch(`${base}/v1/models`).then((r) => r.json())
console.log('models:', models.data.map((m) => m.id).join(','))

const chat = await fetch(`${base}/v1/chat/completions`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ model: 'GigaChat', messages: [{ role: 'user', content: 'привет' }] }),
})
console.log('chat status:', chat.status, (await chat.text()).slice(0, 160))

if (typeof dispose === 'function') dispose()
console.log('smoke ok')
process.exit(0)
