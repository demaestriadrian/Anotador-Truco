// Entrada del servidor de salas: crea partidas compartidas y deriva cada WebSocket a su sala.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { parseMatchState } from '@/core/application/validation'
import type { CreatedRoom } from '@/core/ports/protocol'
import type { Env } from './env'
import { isRoomId, newRoomId, newTokens } from './ids'

export { Room } from './Room'

const RED_LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/

const isAllowedOrigin = (origin: string | undefined, env: Env): boolean => {
    if (!origin || !URL.canParse(origin)) return false
    const { protocol, hostname } = new URL(origin)
    if (protocol === 'https:' && (hostname === env.APP_HOST || hostname.endsWith(`.${env.APP_HOST}`))) return true
    return env.DEV === '1' && RED_LOCAL.test(hostname)
}

const app = new Hono<{ Bindings: Env }>()

app.use(cors({
    origin: (origin, c) => isAllowedOrigin(origin, c.env) ? origin : null,
    allowMethods: ['POST'],
}))

// CORS solo le impide al navegador LEER la respuesta (y no rige para WebSockets): acá se rechaza.
app.use(async (c, next) => {
    if (!isAllowedOrigin(c.req.header('Origin'), c.env)) return c.text('Origen no permitido', 403)
    await next()
})

app.post('/rooms', bodyLimit({ maxSize: 128 * 1024 }), async (c) => {
    const { success } = await c.env.CREATE_LIMIT.limit({ key: c.req.header('CF-Connecting-IP') ?? 'local' })
    if (!success) return c.text('Demasiadas partidas seguidas', 429)

    const state = parseMatchState(await c.req.json().catch(() => null))
    if (!state) return c.text('Partida inválida', 400)

    const roomId = newRoomId()
    const tokens = newTokens()
    await c.env.ROOMS.getByName(roomId).create(state, tokens)
    return c.json<CreatedRoom>({ roomId, token: tokens.full }, 201)
})

app.get('/rooms/:id/ws', (c) => {
    if (c.req.header('Upgrade') !== 'websocket') return c.text('Se esperaba un WebSocket', 426)
    const id = c.req.param('id')
    if (!isRoomId(id)) return c.text('Sala inválida', 400)
    return c.env.ROOMS.getByName(id).fetch(c.req.raw)
})

export default app
