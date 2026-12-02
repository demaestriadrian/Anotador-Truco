# CLAUDE.md

Guía para Claude Code al trabajar en este repositorio. **Rama de trabajo: `dev`.**

## 🎴 Qué es el proyecto

**Anotador de Truco**: un anotador interactivo para el Truco Argentino que replica la
experiencia táctil de los fósforos. El usuario **arrastra y suelta fósforos** (drag & drop)
desde un depósito hacia la zona de cada equipo para sumar puntos, y los devuelve para restar.
Funciona sola en el dispositivo (offline) y, si se quiere, la partida se **comparte en tiempo real**
por link/QR contra un Worker de Cloudflare (`worker/`).

## 🌐 Idioma (regla obligatoria)

- **Responder siempre en español** (chat, tareas y planes).
- **Los comentarios del código deben estar siempre en español.**

> Estas reglas provienen de la configuración previa del proyecto (`.agent/rules/`), ahora
> consolidadas acá tras unificar el trabajo en Claude.

## 🌿 Ramas (regla obligatoria)

Solo existen dos: **`dev`** —donde se trabaja y se commitea— y **`main`**, que es lo publicado y
se actualiza **mergeando `dev`**. No commitear directo en `main`.

Las ramas de la evolución del stack (`GSAP`, `hexagonal-architecture`, `react`, `Lit`, `SolidJS`,
`SolidJS-Claude`, `SolidJS-Core`, `SolidJS-manual`, `0.1`, `0.2`, `to-TypeScript`) se archivaron
como tags **`archivo/<rama>`** y se borraron. Los commits siguen intactos —incluidos los que nunca
llegaron a `main`—; para volver a mirar una:

```bash
git branch <rama> archivo/<rama>
```

## 🔖 Versionado (regla obligatoria)

**Antes de cada `git commit` hay que actualizar `version` en [`package.json`](package.json).**
La app expone esa versión en la UI y en la consola, así que un commit sin bump deja builds
distintas anunciándose con el mismo número.

**Cuándo bumpear**: apenas termina el cambio y **antes** de commitear, con el cambio todavía sin
commitear. El bump viaja **en el mismo commit** que el cambio que lo justifica — nunca en un
commit aparte "de versión", ni después.

**Cuánto bumpear** (SemVer `MAJOR.MINOR.PATCH`), según el tipo del commit:

| Commit | Bump | Ejemplo |
| :--- | :--- | :--- |
| `fix` / `style` / `refactor` / `chore` / `docs` | **PATCH** | `0.6.0` → `0.6.1` |
| `feat` (funcionalidad nueva) | **MINOR** | `0.6.1` → `0.7.0` |
| Hito del roadmap o cambio que rompe compatibilidad | **MAJOR** | `0.7.0` → `1.0.0` |

Si un commit mezcla varios tipos, manda el más alto. Mientras siga en `0.x` la app es pre-1.0:
`1.0.0` queda reservado para cuando cierre la Fase A del [`ROADMAP.md`](ROADMAP.md) (marcador
local completo, con tests de dominio).

**De dónde sale lo que se muestra**: [`vite.config.ts`](vite.config.ts) inyecta con `define` un
`__APP_BUILD__` con la versión del `package.json` + rama, commit corto y fecha de compilación
(en Cloudflare Pages los toma de `CF_PAGES_BRANCH` / `CF_PAGES_COMMIT_SHA`, que es lo único que
hay ahí). [`src/appVersion.ts`](src/appVersion.ts) lo lee y lo publica en dos lados: el pie del
panel de configuraciones y el objeto global `anotador` de la consola del navegador — así se sabe
si lo que se está mirando es la build de `main`, la de `dev` o la local.

## 🚀 Stack tecnológico

| Área | Tecnología |
| :--- | :--- |
| Framework UI | **SolidJS 1.9** (JSX reactivo, `createStore`, `createSignal`, `createEffect`) |
| Lenguaje | **TypeScript 5** (modo `strict`, sin emit — `noEmit`) |
| Bundler / dev server | **Vite 7** (`vite-plugin-solid`, `vite-tsconfig-paths`) |
| Animaciones | **GSAP 3.15** — plugin `Draggable` (arrastre) + tweens `gsap.to/set` con `overwrite:true` (posicionamiento puro, sin Flip) |
| Utilidades matemáticas | **D3 7** (`randomBates`, `randomLogNormal` para dispersión aleatoria de fósforos) |
| Gestor de paquetes | **pnpm** (existe `pnpm-lock.yaml`) |
| Servidor de salas | **Hono** en **Cloudflare Workers** + **Durable Objects** (WebSocket Hibernation, SQLite), en `worker/` |
| Tests | **Vitest 5** (core y cliente en node; servidor en el runtime de Workers con `@cloudflare/vitest-plugin`) |
| PWA | **vite-plugin-pwa 1.3** (Workbox `generateSW`) + `workbox-window` + `sharp` para generar iconos |

> Ya desplegado en **Cloudflare Pages** (https://anotador-truco.pages.dev/, build ligado al repo).
> El servidor de salas es un Worker **aparte** (`anotador-truco-salas`): Pages no puede alojar Durable
> Objects, y así la app conserva su dirección, las PWA instaladas y las partidas guardadas.

## 🛠️ Comandos

```bash
pnpm install         # Instalar dependencias
pnpm dev             # Servidor de desarrollo (Vite, http://localhost:5500)
pnpm dev-h           # Igual que dev pero expuesto en la red (--host)
pnpm build           # Type-check (tsc) + build de producción (vite build) -> dist/
pnpm preview         # Previsualizar el build de producción
pnpm test            # Tests: core + cliente, y servidor (Durable Objects reales, en local)
pnpm dev:worker      # Servidor de salas en local (http://localhost:8787); hace falta para compartir en dev
pnpm check:worker    # Type-check del servidor (`pnpm build` solo mira la app)
pnpm deploy:worker   # Publica el servidor de salas (requiere `wrangler login`)
pnpm icons           # Regenerar los iconos PNG de la PWA (solo si cambió el arte)
```

No hay linter activo (existe `.eslintrc.json` heredado, pero `package.json` no expone script de lint).
Verificar cambios con `pnpm test`, `pnpm build` (corre `tsc`), `pnpm check:worker` si se tocó `worker/`
o `src/core/`, y probando en `pnpm dev`.

## 📂 Arquitectura y estructura

Arquitectura **hexagonal**: el `core` (dominio + aplicación) es la autoridad del marcador y la UI
**reacciona a él**. Punto de entrada: `index.html` → `src/main.tsx` → renderiza `<App />` en `#root`.

```
src/
├── main.tsx                       # Bootstrap: registerSW (PWA) + render(<App/>, #root)
├── core/                          # ⭐ Núcleo agnóstico al framework (sin SolidJS ni DOM)
│   ├── domain/                    # Dominio puro
│   │   ├── permissions.ts         # Permisos de una partida compartida (los aplican servidor y UI)
│   │   ├── constants.ts           # Tipos base TeamId/Phase/Limit + UMBRAL_BUENAS, LIMITES_VALIDOS
│   │   └── entities/
│   │       ├── Match.ts           # Partida: equipos, límite 15/30, buenas/malas, ganador
│   │       └── Team.ts            # Equipo: nombre, score, phase
│   ├── ports/types.ts             # Contratos serializables: Command (+FINALIZE_MATCH), RoomCommand, GameSnapshot, TeamSnapshot + GameEvent (ciclo de vida)
│   │                              # + session.ts (GameSession), protocol.ts (mensajes app ↔ servidor), persistence.ts
│   └── application/
│       ├── GameEngine.ts          # Motor: dispatch / getState / subscribe + subscribeEvents (emite eventos de dominio) + sync (adopta el estado del servidor)
│       └── eventRules.ts          # Reglas (estrategias, OCP) prev→next(+cmd): MATCH_VICTORY/UNDONE/FINALIZED
├── infrastructure/
│   └── adapters/
│       ├── solidGameController.ts # Puente sesión activa↔SolidJS (reconcile) + acciones + onGameEvent/onStateChange
│       ├── remoteGameSession.ts   # Partida compartida: réplica optimista + WebSocket + reconexión
│       └── roomController.ts      # Crear/entrar/salir de una sala, links, y `puedeAnotar`/`puedeAdministrar`
└── ui/                            # Presentación (SolidJS)
    ├── components/
    │   ├── App.tsx                # Raíz; monta ScoreKeeper + VictoryModal + paneles
    │   ├── ScoreKeeper.tsx        # Layout; lee gameState; monta gestos + puentes de reset y de ciclo de vida
    │   ├── VictoryModal.tsx       # Modal de fin de partida: anuncio de ganador + confeti + 2 botones (doble validación)
    │   ├── PointSection.tsx       # Zona de un equipo: 3 grupos × 5 slots vacíos
    │   ├── MatchStick.tsx         # Un fósforo (imagen) + drag + animación
    │   ├── MatchStickStorage.tsx  # Depósito (expone id="matchstick-storage")
    │   ├── TeamName.tsx           # Input de nombre → cambiarNombre()
    │   └── Separator.tsx          # Separadores visuales (línea / cinta)
    ├── hooks/
    │   ├── createMatchstickLogic.ts        # Drag & drop: hitTest, commitDrop (boundary-aware), arrastre asistido, posicionamiento reactivo
    │   ├── createMatchstickAnimation.ts    # Animaciones GSAP puras: setPosition, animateToPosition (overwrite:true), Draggable
    │   ├── createScoreboardGestures.ts     # Composition root de input: rutea gesto → acción
    │   ├── createBoardLayout.ts           # Observa el tamaño del tablero y avisa a los fósforos que se reubiquen
    │   ├── createBoardSync.ts              # Deriva los fósforos del puntaje: único lugar que los pone o saca
    │   └── createMatchLifecycleBridge.ts   # Puente: eventos de CICLO DE VIDA (MATCH_VICTORY/UNDONE/FINALIZED) → modal + pipeline
    ├── input/
    │   ├── gestureRecognizer.ts   # Pointer Events → gestos (tap / two-finger-tap / drag); detectores como estrategias (OCP)
    │   ├── zoomGuard.ts           # Bloquea el zoom táctil de la página (iPhone ignora `user-scalable=no`)
    │   └── zones.ts               # Resolución de zona por COORDENADAS (no por DOM): resolveZoneFromPoint / resolveOriginZone
    ├── lifecycle/
    │   └── matchFinalizedListeners.ts  # Registro OCP de listeners que corren al finalizar (cerrar modal, …futuro)
    ├── store/
    │   ├── presentationStore.ts   # Estado de PRESENTACIÓN: `matches[]` con zone/slotIndex + moveMatchstick + reconcileZone
    │   ├── scoreboardActions.ts   # addPointToZone / removePointFromZone (tap) + puedeMover
    │   ├── victoryStore.ts        # Signal de presentación del modal de victoria (showVictory/hideVictory)
    │   └── matchstickRegistry.ts  # id → handle del fósforo (para el arrastre asistido)
    ├── constants.ts               # ANIMATION_DURATION + GESTURE (umbral de movimiento tap vs drag)
    ├── styles/                    # CSS modular (index importa el resto, incl. victoryModal.css)
    └── utils/index.ts             # Posiciones aleatorias (D3) + tipos
```

### ⭐ Dos estados, bien separados

- **Dominio (autoridad)**: el `GameEngine` (en `core/`) es el único dueño del puntaje, nombres,
  límite, buenas/malas y ganador. La UI lo lee vía `gameState` de `solidGameController` (un store de
  Solid sincronizado con `reconcile`). Acciones: `sumarPunto`, `restarPunto`, `cambiarNombre`,
  `cambiarLimite`, `reiniciar` → cada una despacha un `Command` al engine.
- **Presentación**: `src/ui/store/presentationStore.ts` (`presentationState`) mantiene solo lo visual
  de los fósforos: array único `matches: MatchStickData[]` donde cada elemento tiene `zone` (`'storage'|'A'|'B'`)
  y `slotIndex`. `reconcileZone` los lleva a los que corresponden al puntaje; **nada de esto toca el
  puntaje**.

### 🔌 Por qué comando-in / snapshot-out / **evento-out**

`Command`, `GameSnapshot` y `GameEvent` son objetos planos **serializables**: los mismos contratos
son los que viajan al servidor de salas: despachar local = enviar por WebSocket.

### 🔄 Los fósforos se derivan del puntaje

`createBoardSync` escucha cada cambio de estado (`onStateChange`, síncrono) y llama a
`reconcileZone(zona, scorePrevio, scoreNuevo)` para el equipo que cambió. Es el **único** lugar que
pone o saca fósforos: da lo mismo si el punto vino de un tap, un arrastre, otro dispositivo o una
partida restaurada. Los gestos solo despachan comandos.

- La cantidad sale del dominio (`puntosDeFase` / `faseVisible`): al cruzar 15→16 la zona se vacía y
  cuenta desde 1; al volver a 15 se rellena. El core **mantiene el puntaje acumulado**.
- Un arrastre despacha dentro de `withPreferredMatchstick(id, …)`, para que el fósforo que queda en la
  mesa (o vuelve al depósito) sea el que el usuario tenía en la mano.
- Hay **31 fósforos**: 30 para el máximo en mesa (15+15) + 1 de respaldo para anotar el punto del
  ganador cuando ambos están en 15.

### 🌐 Partida compartida (salas)

```
Pages (SolidJS) ──POST /rooms──▶ Worker (Hono) ──▶ Durable Object `Room` (1 por sala)
      ◀──────── WebSocket ─────────────────────▶   el MISMO GameEngine + SQLite + permisos
```

- **Sesión intercambiable**: `solidGameController` espeja una `GameSession`. La local es el
  `GameEngine`; la compartida, `RemoteGameSession`. La UI del marcador no distingue entre ambas.
- **Permisos por link** (`core/domain/permissions.ts`): `full`, `team_a`, `team_b`, `view`. Cada uno es
  un token al azar dentro del hash `/#/sala/<id>/<token>`, que se borra de la URL al entrar. El
  **servidor** los hace cumplir; la UI solo los refleja (`puedeAnotar`, `puedeMover`, `visible` en los
  ítems de configuración). Al agregar un comando hay que decidir quién puede usarlo en `canExecute`.
- **El servidor es la autoridad**: cada mensaje trae el estado completo. El cliente aplica al instante
  y, con cada respuesta, parte del estado del servidor y reaplica lo no confirmado.
- **Sin conexión no se anota**: se ve el último puntaje con "Reconectando…". Al volver, lo pendiente se
  **descarta** (reenviarlo podría anotar dos veces).
- **"Nueva Partida"** en una sala manda `NEW_MATCH`: se crea otra sala con links nuevos y cada uno pasa
  a ella con su mismo permiso (`MOVED`). El link viejo redirige hasta que la sala vence.
- Una sala sin movimientos se borra a los **7 días** (alarma del Durable Object).
- **La partida local no se toca** al entrar a una sala: se recupera al salir.
- **URL del servidor**: `VITE_ROOMS_URL`, en `.env.production`. Sin ella, en producción no se ofrece compartir; en
  dev se usa el puerto 8787 de la misma máquina.
- Si cambia el protocolo de forma incompatible, subir `PROTOCOL_VERSION` (hay PWA con versiones
  cacheadas) y **publicar el Worker antes que la app**.

### 🏆 Fin de partida con doble validación (mismo mecanismo de eventos)

El ciclo de vida de la partida se expresa con las **mismas reglas → eventos** (en `eventRules.ts`, las
reglas reciben también el `Command` para distinguir transiciones idénticas en el snapshot):

- **Condición de victoria alcanzada** → `MATCH_VICTORY` (regla `VictoryRule`: cualquier `ADD_POINTS`
  que deje un ganador). El core **no borra nada** (doble validación): solo avisa.
  `createMatchLifecycleBridge` lo traduce en `showVictory` y el **`VictoryModal`** anuncia al ganador con
  confeti (`canvas-confetti`).
- **Partida decidida = puntaje bloqueado**: `Match.addPoints` es un **no-op si `isFinished()`** (el
  ganador queda fijo en el límite). Pero el intento igual dispara `VictoryRule` → `MATCH_VICTORY`, así
  que **sumar otra vez no cambia el score y re-muestra el modal**.
- **"Nueva Partida"** → `finalizarPartida()` despacha `FINALIZE_MATCH`: el core resetea ambos a 0 y emite
  `MATCH_FINALIZED`. El puente recorre el **registro OCP** `MATCH_FINALIZED_LISTENERS` (cerrar modal;
  futuro: historial/sonido/estadísticas = una línea más en el array, **sin tocar el core**).
- **"✕" (cerrar)** → solo `hideVictory()` (presentación): descarta el anuncio sin tocar el puntaje (queda
  en el límite). _El gesto de **−1** sigue disponible para corregir un punto mal anotado_ (`REMOVE_POINTS`
  baja del límite → `winner` vuelve a null → `MATCH_VICTORY_UNDONE` → el juego sigue).

El overlay del modal (`z-index` alto, full-screen) intercepta los pointer events, así no se anotan
puntos "por detrás" mientras está abierto. Los puntos de UI (`addPointToZone` / `commitDrop`) chequean
`gameState.finished` para no colocar un fósforo fantasma cuando el core bloquea el punto.

### 👆 Gestos de input (táctil + mouse)

Una capa de input desacoplada (SRP/OCP) convive con el drag & drop:

- `ui/input/gestureRecognizer.ts` traduce **Pointer Events** a gestos semánticos (`tap`, `two-finger-tap`,
  `drag-start/move/end`) mediante **detectores como estrategias** (sumar swipe/3-dedos = nuevo detector, sin tocar el resto).
- `createScoreboardGestures` (montado en `ScoreKeeper`, fase de captura sobre `.scorekeeper`) rutea gesto → acción:
  **tap / click izq = +1**, **two-finger-tap / click der = −1**, **drag sobre zona vacía = arrastre asistido**
  (engancha el último fósforo de esa zona). La zona se resuelve por **coordenadas** (`ui/input/zones.ts`), no por DOM.
- Tap vs drag se diferencian por umbral de movimiento (`GESTURE.MOVE_THRESHOLD`); el arrastre directo sobre
  un fósforo lo sigue manejando su `Draggable` de GSAP.

## 🎯 Cómo funciona el drag & drop (clave del proyecto)

Los fósforos **siempre permanecen en el DOM del storage** (`#matchstick-storage`); nunca se
re-parentan. El posicionamiento visual se logra únicamente con GSAP transforms (`x`/`y`/`width`/`height`/`rotation`).

1. Cada `MatchStick` genera su posición aleatoria en el storage (`positionRandomX/Y`) y crea controles de animación (`createMatchstickAnimation`).
2. En `onMount`, `createMatchstickLogic` calcula la posición inicial y hace `setPosition` instantáneo; luego registra el `Draggable`.
3. Al soltar (`onRelease`), `hitTest` decide la zona destino (`#section-A` / `#section-B`).
4. `commitDrop(toZone)` despacha al core (`sumarPunto`/`restarPunto`) prefiriendo ese fósforo; `createBoardSync` acomoda la mesa según el puntaje. Si el fósforo no cambió de lugar (sin permiso, misma zona), rebota.
5. Un `createEffect(on(..., { defer: true }))` observa el cambio de `zone`/`slotIndex` en el store y calcula la posición del slot destino con `getSlotPosition` (vía `getBoundingClientRect` del div `.matchstickPosition[data-team][data-slot]`), luego anima con `animateToPosition`.
6. `createBoardLayout` observa (`ResizeObserver`) el tablero y sus partes: guarda el tamaño del slot en `matchstickSize` (ancho/alto de todos los fósforos) y sube `layoutVersion`. Con cada cambio, los fósforos se reubican **al instante** en su slot o en el depósito, salvo el que esté en la mano. No alcanza con mirar el tamaño del slot: si solo cambia el alto, los slots se mueven sin cambiar de tamaño.

### 🍎 Safari / iPhone

- **Zonas seguras**: con `viewport-fit=cover` la página ocupa toda la pantalla. El notch y la barra de inicio se esquivan con `--safe-top/right/bottom/left` (en `index.css`); todo lo que toque un borde tiene que usarlas.
- **`--board-w`** es la única fuente del ancho del tablero. No usar `aspect-ratio` dentro de los flex: Safari lo resuelve distinto.
- **Zoom de la página bloqueado** en dos capas: `touch-action: none` en `html` (lo que scrollea lleva `pan-y`) y `zoomGuard.ts`, que cancela pellizcos y dobles toques. Si igual queda ampliada, se deja pellizcar para achicarla. Todo campo de texto necesita al menos 16px al enfocarse.
- **Mínimo soportado: Safari 15.4** (`svh`/`dvh`, `crypto.randomUUID`), fijado en `build.target`.

## 📱 PWA (instalable + offline)

La app es una **PWA instalable**. Es una capa de _plataforma_, ortogonal a la arquitectura
hexagonal: no toca `core/`, `infrastructure/` ni `ui/`.

- **`vite-plugin-pwa`** configurado en [`vite.config.ts`](vite.config.ts) en modo `generateSW`
  (Workbox). Genera `dist/manifest.json` + `dist/sw.js` y le inyecta el `<link rel="manifest">` al HTML.
- **`manifestFilename: 'manifest.json'`** en vez del default `.webmanifest`: Cloudflare Pages sirve
  `.json` como `application/json` de forma garantizada y manda `x-content-type-options: nosniff`,
  así que conviene no depender de su tabla MIME.
- **`globPatterns` ampliado** a `webp` y `mp3`: sin eso el paño y los sonidos no quedarían offline.
  `ico` se excluye a propósito (`public/img/favicon.ico` pesa ~750 KB).
- **`registerSW({ immediate: true })`** en [`src/main.tsx`](src/main.tsx), con `registerType: 'autoUpdate'`:
  el SW nuevo toma control solo. Los tipos del módulo virtual vienen de la referencia a
  `vite-plugin-pwa/client` en [`src/vite-env.d.ts`](src/vite-env.d.ts).
- **`workbox-window` es dependencia directa a propósito**: `virtual:pwa-register` la importa desde el
  bundle de la app y el `node_modules` estricto de pnpm no la resuelve si es solo transitiva.
- **`devOptions: { enabled: false }`** → no hay service worker en `pnpm dev` (para no pelear con la
  caché). La PWA se prueba con `pnpm build && pnpm preview`.
- **Iconos**: `public/icons/`. El arte fuente es `icon.svg` (**provisorio**, con todo el dibujo dentro
  de la zona segura maskable) y los PNG los deriva `pnpm icons`
  ([`scripts/generate-icons.mjs`](scripts/generate-icons.mjs)). Si se deja un
  `assets/icon-source.png`, el script lo prefiere y le aplica el margen de zona segura al maskable.
  **Los PNG se commitean**: el build de Pages no corre `sharp`.

## 📐 Convenciones

- **Alias de import**: `@/*` → `src/*` (configurado en `tsconfig.json` + `vite-tsconfig-paths`).
  Ej.: `import { gameState } from '@/infrastructure/adapters/solidGameController'`.
- **Hooks SolidJS** con prefijo `create*` (no `use*`), siguiendo la convención de Solid.
- **JSX de Solid**: usar `class` (no `className`), `<For>`, `<Show>` en vez de `.map`/ternarios.
- TypeScript estricto: `noUnusedLocals` y `noUnusedParameters` activos — no dejar variables sin usar.
- CSS modular bajo `src/ui/styles/`; `index.css` importa el resto.

## 🐞 Notas y estado

- El salto visual al finalizar la animación (bug del Flip approach) está **resuelto**: al no
  re-parentar ni usar `Flip`, los fósforos se posicionan suavemente con `gsap.to` puro.
- Los tweens de GSAP usan **`overwrite: true`**: un tween nuevo mata al anterior del mismo fósforo.
  Sin esto, al entrar a buenas un fósforo podía recibir dos tweens a la vez (vaciado→depósito 0.5s y
  colocación→slot 0.3s) y el más largo ganaba, dejándolo en el depósito.
- `PointSection` ahora expone slots vacíos con `data-team`, `data-slot`, `data-rotation` (sin renderizar `MatchStick` adentro).
  `MatchStickStorage` itera **todos** los fósforos (no solo los del storage).
- La Fase A del `ROADMAP.md` está completa; de la Fase C quedan hechas las salas en tiempo real.
- `README.md` todavía describe la arquitectura anterior (vanilla/hexagonal). Tomalo como contexto
  histórico; la fuente de verdad es este `CLAUDE.md` + `ROADMAP.md`.

## 🧠 Grafo de conocimiento (graphify)

El proyecto se indexa con **graphify** a un grafo de conocimiento consultable, en `graphify-out/`
(ignorado por git: es un artefacto local y regenerable). Reglas para mantenerlo útil:

- **Consultar primero**: si existe `graphify-out/graph.json`, ante preguntas sobre el código
  (arquitectura, qué llama a qué, flujo de datos) usar `/graphify query "<pregunta>"` antes de leer
  archivos a mano — responde desde el grafo y gasta muchos menos tokens.
- **Si no existe el grafo**: construirlo con `/graphify .` (excluye `node_modules`/`dist` vía `.gitignore`).
- **Mantenerlo actualizado**: después de cambios de código en `src/` (agregar, mover o renombrar
  archivos, o cambiar relaciones entre módulos), refrescar con `/graphify . --update` (incremental:
  solo reprocesa lo cambiado; el AST no usa LLM). Tras un refactor grande, `/graphify . --update --mode deep`.
- Es **local y regenerable**: no se commitea; cada clon lo reconstruye con `/graphify .`.

## 📜 Historia y visión

- **`HISTORIAL.md`** — roadmap de *lo que ya se hizo*, reconstruido desde el historial de Git
  (evolución de stacks: Vanilla → TypeScript/Vite → GSAP → Hexagonal → React → Lit → SolidJS).
- **`ROADMAP.md`** — visión a futuro del autor (multijugador en tiempo real con Hono + WebSockets,
  con despliegue previsto en Cloudflare).
