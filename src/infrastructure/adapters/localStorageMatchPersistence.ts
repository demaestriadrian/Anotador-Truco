// Adapter de persistencia de la partida en localStorage.
//
// Implementa el puerto `MatchPersistencePort` del core: el core pregunta/guarda a través del
// contrato y este módulo resuelve el "dónde". (El servidor de salas tiene el suyo sobre SQLite.)
import type { MatchPersistencePort, PersistedMatchState } from '@/core/ports/persistence'
import { parseMatchState } from '@/core/application/validation'

const STORAGE_KEY = 'anotador-truco/match'

export const localStorageMatchPersistence: MatchPersistencePort = {
    load: () => {
        try {
            const raw = localStorage.getItem(STORAGE_KEY)
            if (!raw) return null
            // Puede venir corrupto o de una versión vieja del esquema.
            const state = parseMatchState(JSON.parse(raw))
            if (state) return state
            localStorage.removeItem(STORAGE_KEY)
        } catch {
            // JSON corrupto o localStorage inaccesible: se trata como "no hay partida".
        }
        return null
    },

    save: (state: PersistedMatchState) => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
        } catch {
            // Cuota llena o storage bloqueado: la partida sigue funcionando sin persistir.
        }
    },
}
