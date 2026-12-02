# 🗺️ Roadmap del Anotador de Truco

Este documento muestra **dónde estamos** y **qué queremos lograr**. Para la historia de *lo que ya
se hizo* (evolución de stacks según Git) ver [`HISTORIAL.md`](./HISTORIAL.md); para el detalle del
refactor hexagonal recién terminado ver [`plan.md`](./plan.md).

## 🎯 Visión

Transformar el anotador de un marcador táctil local a una **plataforma de Truco multijugador en
tiempo real**: dos personas, cada una en su dispositivo, sincronizando la misma partida, sin perder
la experiencia de "arrastrar los fósforos". El **core de reglas desacoplado** es la pieza que hace
esto posible: hoy corre en el navegador; mañana, el mismo core corre en el servidor.

---

## 📍 Estado actual — Junio 2026  ·  **← ESTÁS ACÁ**

Marcador local funcionando sobre **arquitectura hexagonal con el core como autoridad**.

- [x] UI en **SolidJS** con drag & drop de fósforos (**GSAP Draggable** + posicionamiento puro `gsap.to` sin Flip).
- [x] **Core hexagonal desacoplado** del framework:
  - [x] Dominio puro: `Match` / `Team`, puntos, **buenas/malas**, **límite 15/30**, ganador.
  - [x] `GameEngine` con API **comando-in / snapshot-out / subscribe** (contratos serializables).
  - [x] Adaptador SolidJS (`solidGameController`) que espeja el estado vía `reconcile`.
- [x] **La UI responde al core**: el drag despacha comandos (`sumarPunto`/`restarPunto`) y la vista
  refleja el snapshot del engine.
- [x] **Sin salto visual al animar**: fósforos siempre en el DOM del storage, posicionados con GSAP
  transforms (`overwrite:true`); `createEffect` reactivo dispara la animación cuando cambia `zone`/`slotIndex`.
- [x] **Gestos de input desacoplados** (SRP/OCP): tap/click = +1, two-finger/click-der = −1, y arrastre
  asistido (`gestureRecognizer` + detectores como estrategias), conviviendo con el drag & drop.
- [x] **La mesa se deriva del puntaje**: al cruzar el límite malas↔buenas (15↔16) la zona se vacía o se
  rellena sola; el puntaje sigue acumulado.
- [x] **Fin de partida con doble validación** (`evento-out`): al llegar al límite el core emite
  `MATCH_VICTORY` (no borra nada) → modal de ganador con confeti. El puntaje del ganador queda
  **bloqueado en el límite** (`addPoints` no-op si terminó; reintentar re-muestra el modal). "Nueva
  Partida" despacha `FINALIZE_MATCH` (reset + `MATCH_FINALIZED` → pipeline de listeners); "✕" solo
  descarta el anuncio (el gesto −1 sigue sirviendo para corregir un punto mal anotado).
- [x] Tooling: **pnpm**, build de producción (`tsc` + Vite) en verde.

> El core ya está listo para crecer: agregar reglas = agregar comandos/eventos; sincronizar = enviar
> los mismos comandos por la red. No hay que reescribir el dominio.

---

## 🚀 Fases hacia adelante

### Fase A — Completar el marcador local _(corto plazo)_
El core ya soporta casi todo; falta exponerlo en la UI y endurecerlo.
- [x] **Selector de límite 15/30** en la UI.
- [x] **UI de ganador / fin de partida** — modal de victoria con confeti, doble validación
  (finalizar vs. cerrar; puntaje bloqueado en el límite) y pipeline de finalización extensible
  (`MATCH_FINALIZED_LISTENERS`).
- [x] **Fósforos 100% derivados del core** (`createBoardSync` + `reconcileZone`).
- [x] **Persistencia local** en `localStorage` (sobrevivir a recargas).
- [x] ~~Pulir errores visuales de las animaciones Flip~~ — resuelto al eliminar Flip del drag.
- [x] **Tests de dominio con Vitest** (el `GameEngine` es puro → fácil de testear:
  clamp de puntos, transición malas→buenas, ganador a 15 y a 30).

### Fase B — Reglas del Truco _(mediano plazo)_
Extender el dominio de "marcador" a "motor de reglas", aprovechando la base hexagonal.
- [ ] **Envido**: Envido / Real Envido / Falta Envido.
- [ ] **Truco**: Truco / Retruco / Vale Cuatro.
- [ ] **Flor**: Flor / Contraflor.
- [ ] **Gestión de mano y turnos** (game loop secuencial).
- [ ] Modelado como nuevos `Command`/eventos del dominio, sin romper el marcador existente.

### Fase C — Backend & sincronización _(Cloudflare + Hono)_
El objetivo grande: dos instancias en tiempo real reusando el core.
- [x] **Servidor con Hono sobre Cloudflare Workers** (`worker/`).
- [x] **Tiempo real con Durable Objects + WebSockets** (patrón de CF): el `GameEngine` corre dentro
  del Durable Object como autoridad compartida.
- [x] **Reusar el core tal cual**: los mismos `Command` y `GameSnapshot` viajan por el socket.
- [x] **Salas (rooms)** por link o QR, con permiso por link: anotar en los dos equipos, en uno, o solo ver.
- [x] **Sincronización optimista**: la UI aplica el comando local y corrige si el server lo rechaza.
- [ ] ~~Monorepo con pnpm workspaces~~ — no hizo falta: `worker/` importa `src/core` con el alias `@/`.
  Reconsiderar si aparece un tercer consumidor del core.

### Fase D — Experiencia móvil & PWA _(largo plazo)_
- [ ] **Touch events** afinados para los fósforos en pantallas táctiles.
- [ ] **PWA** instalable en el teléfono.
- [ ] **Haptics**: vibración al soltar un fósforo.

---

## 🏗️ Evolución de la arquitectura

### Partida local — Core en el navegador
```mermaid
graph LR
    UI["UI SolidJS"] -->|comando| Engine["GameEngine (core)"]
    Engine -->|snapshot| UI
    Engine --> Domain["Dominio: Match / Team"]
```

### Partida compartida — Cliente-servidor sincronizado (Cloudflare)
El **mismo core** corre también en el servidor; el cliente pasa a ser una vista optimista.
```mermaid
graph TD
    ClientA["Cliente A (móvil)"] <-->|WebSocket| DO["Durable Object - Hono"]
    ClientB["Cliente B (móvil)"] <-->|WebSocket| DO
    DO --> Engine["GameEngine compartido"]
    Engine --> Domain["Dominio (reglas reutilizables)"]
```

## 🛠️ Decisiones de stack

| Componente | Elección | Razón |
| :--- | :--- | :--- |
| **UI** | SolidJS + GSAP | Reactividad fina; fósforos posicionados con `gsap.to` puro + `Draggable`. |
| **Core** | TS puro (hexagonal) | Agnóstico al framework y al runtime → reutilizable en cliente y server. |
| **Gestor** | **pnpm** | Compatible con npm/Cloudflare; ideal para workspaces del futuro monorepo. |
| **Backend** | **Hono** | Runtime-agnóstico (corre en Cloudflare Workers, Node, Deno o Bun). |
| **Despliegue / tiempo real** | **Cloudflare Workers + Durable Objects** | WebSockets y estado compartido por sala en el edge. |

---
_Norte del proyecto: un core de reglas sólido y desacoplado que sirva igual en local y en la nube._
