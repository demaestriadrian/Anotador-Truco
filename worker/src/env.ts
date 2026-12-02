import type { Room } from './Room'

// Bindings de wrangler.jsonc.
export interface Env {
    ROOMS: DurableObjectNamespace<Room>
    CREATE_LIMIT: RateLimit
    APP_HOST: string
    DEV: string
}
