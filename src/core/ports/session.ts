// Partida que la UI está mirando, sin importar quién decide: el `GameEngine` local ya cumple este
// contrato, y `RemoteGameSession` lo cumple contra el servidor de una partida compartida.
import type { Command, GameEventListener, GameSnapshot, GameStateListener } from '@/core/ports/types'

export interface GameSession {
    dispatch(cmd: Command): void
    getState(): GameSnapshot
    subscribe(fn: GameStateListener): () => void
    subscribeEvents(fn: GameEventListener): () => void
}
