import { ROLES, type Role } from '@/core/domain/permissions'

export type Tokens = Record<Role, string>

const randomId = (bytes: number): string =>
    btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
        .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

export const newRoomId = () => randomId(9)
export const isRoomId = (id: string) => /^[\w-]{12}$/.test(id)

// 128 bits: el token es lo único que separa a un extraño de la partida, no puede adivinarse.
export const newToken = () => randomId(16)
export const newTokens = () => Object.fromEntries(ROLES.map(role => [role, newToken()])) as Tokens
