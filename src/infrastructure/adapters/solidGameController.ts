// Adaptador que conecta el core (framework-agnóstico) con SolidJS.
//
// Esto es lo que hace que "la UI responda al core": el origen de verdad del marcador es la SESIÓN
// activa (el `GameEngine` local, o una partida compartida). El store de Solid es solo un ESPEJO
// reactivo de su estado: cada vez que la sesión emite un snapshot, lo reconciliamos dentro del
// store y la UI reacciona de forma granular. La UI nunca muta el estado directamente; solo despacha
// comandos a través de las acciones que se exportan acá.
import { createStore, reconcile } from 'solid-js/store';

import { GameEngine } from '@/core/application/GameEngine';
import { localStorageMatchPersistence } from '@/infrastructure/adapters/localStorageMatchPersistence';
import type { GameSession } from '@/core/ports/session';
import type { GameEventListener, GameSnapshot } from '@/core/ports/types';
import type { TeamId, Limit } from '@/core/domain/constants';

// Partida de este dispositivo. Con el puerto de persistencia inyectado, el engine restaura solo la
// partida guardada al construirse y guarda cada cambio.
export const localEngine = new GameEngine({ persistence: localStorageMatchPersistence });

let session: GameSession = localEngine;

// `state` es el espejo reactivo; `setState` solo lo usa este módulo para sincronizar.
const [state, setState] = createStore<GameSnapshot>(session.getState());

// Estado reactivo de SOLO LECTURA: la UI lee de acá, nunca lo muta.
export const gameState = state;

// `reconcile` calcula el diff mínimo contra el store actual para que Solid actualice únicamente lo
// que cambió (reactividad granular), en lugar de reemplazar el árbol entero.
const stateListeners = new Set<() => void>();
const mirror = (s: GameSnapshot) => {
  setState(reconcile(s));
  stateListeners.forEach((fn) => fn());
};

// Aviso de "cambió el estado", posterior a actualizar `gameState`. Es síncrono respecto del
// comando: la mesa ya quedó acomodada cuando la acción retorna.
export const onStateChange = (fn: () => void) => {
  stateListeners.add(fn);
  return () => {
    stateListeners.delete(fn);
  };
};

// Canal de eventos de dominio: la UI se suscribe para reaccionar a las decisiones del core
// (p.ej. anunciar al ganador). El adapter no conoce la presentación.
const eventListeners = new Set<GameEventListener>();
export const onGameEvent = (fn: GameEventListener) => {
  eventListeners.add(fn);
  return () => {
    eventListeners.delete(fn);
  };
};

let detach = () => {};
const attach = () => {
  const offState = session.subscribe(mirror);
  const offEvents = session.subscribeEvents((event) => eventListeners.forEach((fn) => fn(event)));
  detach = () => {
    offState();
    offEvents();
  };
};
attach();

// Cambia la partida que muestra la app (local ↔ compartida). Las suscripciones de la UI no se enteran.
export const setSession = (next: GameSession) => {
  detach();
  session = next;
  attach();
  mirror(session.getState());
};

// Acciones: el ÚNICO canal por el que la UI modifica el marcador. Cada una traduce
// una intención de la UI en un comando serializable que se despacha a la sesión.
export const sumarPunto = (id: TeamId) =>
  session.dispatch({ type: 'ADD_POINTS', teamId: id, amount: 1 });

export const restarPunto = (id: TeamId) =>
  session.dispatch({ type: 'REMOVE_POINTS', teamId: id, amount: 1 });

export const cambiarNombre = (id: TeamId, name: string) =>
  session.dispatch({ type: 'SET_TEAM_NAME', teamId: id, name });

export const cambiarLimite = (limit: Limit) =>
  session.dispatch({ type: 'SET_LIMIT', limit });

export const reiniciar = () => session.dispatch({ type: 'RESET' });

// "Nueva Partida". Local: el core resetea ambos a 0 y emite MATCH_FINALIZED para que corra el
// pipeline de finalización. Compartida: el servidor abre otra sala y lleva a todos ahí.
export const finalizarPartida = () => session.dispatch({ type: 'FINALIZE_MATCH' });
