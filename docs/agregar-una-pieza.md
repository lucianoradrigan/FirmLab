# Cómo agregar una pieza (sensor, actuador, pantalla o entrada)

Hay dos caminos, según dónde deba quedar la pieza.

## 1. Desde la plataforma: el asistente `#/parts/new`

En **Piezas** (`#/parts`), el enlace «Add a part» abre un formulario que describe la pieza:

- **Qué es:** nombre, id (sale del nombre), tipo y descripción.
- **Cómo se conecta:** el bus (GPIO, PWM, ADC, I²C o SPI) y sus señales, una fila por pin que va a la
  placa, con lo que necesita de ella. En I²C, además, sus direcciones.
- **Alimentación y niveles:** rango de alimentación, la salida más alta (para avisar si supera el
  nivel lógico de la placa) y advertencias.
- **Hoja de datos:** enlace, título y un dato con su origen; o «genérica» (un botón, un LED).

El formulario revisa la pieza mientras se escribe y muestra cómo la conectaría FirmLab en cada placa
del curso: el pin de cada señal y su esquemático. Después se puede:

- **Guardar en el servidor del curso** (`POST /api/user-parts`): la ve todo el que use esa
  instalación, en el catálogo (marcada «added on this server») y en «Add a part» de los proyectos.
  Se guarda junto a las placas agregadas (`BOARDS_DIR/_parts/<id>.json`, o `USER_PARTS`), y la
  pueden agregar o quitar las mismas personas que las placas (`BOARDS_EDITORS`).
- **Descargar `module.json`**, para sumarla al curso en git (camino 2).

Una pieza así **se conecta, se revisa y se dibuja** como las del catálogo (comprobaciones,
esquemático, KiCad, armado 3D, lista de piezas), pero **no se simula**: en un proyecto no tiene
deslizador ni modelo detrás.

Las reglas están una sola vez en `packages/pack-schema/src/user-part.ts` y se repiten en Python
en `apps/api/firmlab_api/user_parts.py`. `packages/pack-schema/fixtures/user-part-cases.json` tiene
los casos en que ambas deben coincidir. Son un perfil más estrecho de `module.json`:
- solo los campos de arriba;
- `simulation` siempre `{ "model": "none", "engines": [] }`;
- sin correos electrónicos;
- como máximo 32 KB, 16 señales, 8 direcciones I²C y 24 V.

## 2. En el repositorio: `packs/components/<id>/module.json`

Una carpeta con su `module.json` (esquema en `packages/pack-schema/src/module.ts`), sin código. El
archivo que descarga el asistente sirve de punto de partida. En git, la pieza puede además:

- **Simularse:** su modelo en sim-core (`packages/sim-core/src/parts/` o `src/sensors/`) y
  `simulation.model`, `simulation.part` y `simulation.engines` en el `module.json`.
- **Tener modelos medidos:** [`modelos-de-sensor.md`](modelos-de-sensor.md).
- **Tener símbolo y huella de KiCad propios:** `component.json`, en [`kicad.md`](kicad.md).
- **Tener textos traducidos, labs y ejemplos de código:** `integration:catalog.<id>`,
  `parts:about.<id>` y `platform/part-examples`.
