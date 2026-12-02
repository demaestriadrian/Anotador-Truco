// Contrato entre la app y el servidor de salas (worker/). SOLO tipos y constantes.
//
// El servidor es la autoridad: cada mensaje suyo que toca la partida lleva el estado COMPLETO, así
// el cliente nunca tiene que reconstruirlo a partir de una secuencia de cambios.
import type { Role } from '@/core/domain/permissions'
import type { PersistedMatchState } from '@/core/ports/persistence'
import type { RoomCommand } from '@/core/ports/types'

// Se sube cuando un cliente viejo dejaría de entenderse con el servidor (la PWA puede quedar cacheada).
export const PROTOCOL_VERSION = 1

// Latido: el servidor lo contesta sin despertar a la sala.
export const PING = 'ping'
export const PONG = 'pong'

// Token de cada permiso compartible por quien lo recibe.
export type RoomTokens = Partial<Record<Role, string>>

export type ClientMessage =
    // Primer mensaje obligatorio. El token viaja acá y no en la URL, para que no quede en logs.
    | { type: 'HELLO'; token: string; version: number }
    | { type: 'COMMAND'; cmdId: string; cmd: RoomCommand }
    | { type: 'NEW_MATCH' }                  // sala nueva con links nuevos; todos pasan a ella
    | { type: 'ROTATE_LINK'; role: Role }    // revoca el link de ese permiso y crea otro

// Por qué el servidor corta la conexión. Ninguno se arregla reintentando.
export type RoomErrorCode =
    | 'version'      // la app es de otra versión del protocolo
    | 'token'        // link inválido o revocado
    | 'not-found'    // la sala no existe o venció
    | 'bad-message'

export type ServerMessage =
    | { type: 'WELCOME'; role: Role; state: PersistedMatchState; tokens: RoomTokens }
    // Comando aplicado. Le llega a todos; `cmdId` le dice al emisor que el suyo quedó confirmado.
    | { type: 'APPLIED'; cmdId: string; cmd: RoomCommand; state: PersistedMatchState }
    // Comando sin efecto o sin permiso: solo al emisor.
    | { type: 'REJECTED'; cmdId: string; state: PersistedMatchState }
    | { type: 'MOVED'; roomId: string; token: string }
    | { type: 'TOKENS'; tokens: RoomTokens }
    | { type: 'ERROR'; code: RoomErrorCode }

// Respuesta de `POST /rooms` (el cuerpo del pedido es el `PersistedMatchState` inicial).
export interface CreatedRoom {
    roomId: string
    token: string    // permiso 'full' del creador
}
