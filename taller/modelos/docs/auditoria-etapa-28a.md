# Bitácora — Etapa 28A: modelos 3D de piezas, protoboard y cables

Taller `firmlab-modelos`, sin supervisión. Empieza el 2026-12-19. Contrato con la 28B: §2 de
`FirmLab/docs/claude/claude-code-etapa-28a-modelos-piezas.md`.

## Checkpoints

### 2026-12-19 · checkpoint 0 (inicio)
- Leído: §6 del estado, Partes 8 y 9 del traspaso, README, guía de estilo, `materiales.json`,
  `scripts/` (en especial `zero2w.py`, el modelo propio de la Etapa 25), los `module.json` de las
  piezas de Colegio, `content/colegio/projects.ts` e `ids.ts`, y `domain/schematic/netlist.ts`.
- La sesión corre la 28A y después la 28B (no en paralelo): la 28B instala lo que deje esta.

## Documento frente al código (se sigue el código)

- **Pines:** el documento pone de ejemplo `pin:anode`, `pin:VCC`, `pin:SIG`; los `module.json` solo
  traen la **señal** (LED: `ANODE`; servo: `SIGNAL`), y el resto de los pines los agrega
  `domain/schematic/netlist.ts` (LED: `K`; botón: `2`; potenciómetro: `1` y `3`; LDR: `1`; el resto:
  `VCC` y `GND`). Se usan **los nombres del netlist**, que es la única verdad de la 26: LED
  `ANODE`/`K`, servo `GND`/`VCC`/`SIGNAL`, resistencia `1`/`2`. Las patitas físicas que el netlist
  no tiene (las dos extra del botón) van como `OUT_B` y `2_B`, y la ficha dice con cuál están unidas.
- **El netlist da `VCC` y `GND` a piezas que no los tienen:** el zumbador pasivo (dos patitas: `IN` y
  `GND`) y el teclado 4×4 (solo `R1…R4`, `C1…C4`). Los modelos tienen las patitas reales; la 28B
  tiene que tratar esos pines del netlist como «sin patita» (anotado para la 28B).
- **La LCD 16×2 no está en el catálogo** (`packs/components` no tiene `lcd`), y ningún proyecto de
  Colegio la usa. Se hace igual (§28A.4) con los nombres estándar de los módulos HD44780 (`VSS`,
  `VDD`, `V0`, `RS`, `RW`, `E`, `D0…D7`, `A`, `K`) y la variante I²C (`GND`, `VCC`, `SDA`, `SCL`).
- **`buzzer-active` también es de Colegio** (`content/colegio/ids.ts`, `COLEGIO_PARTS`), aunque el
  documento no lo lista: se agrega al lote 2 junto al pasivo.
- **three.js quita los `:` del nombre** de los nodos (`PropertyBinding.sanitizeNodeName`); FirmLab
  ya lee el nombre original de `userData.name` (`glb-scene.ts`, `fileName`). La 28B debe hacer lo mismo.

## 28A.0 Inventario y fichas

Piezas de los 10 proyectos de Colegio (`content/colegio/projects.ts`, `parts` y `materials`):
`led` (rojo, amarillo, verde), `button`, `potentiometer`, `ldr`, `buzzer-passive`, `servo`, `hc-sr04`,
`keypad-4x4`; además `breadboard`, `jumpers`, `r220` y `r10k`. `COLEGIO_PARTS` suma `buzzer-active`.
Lista del documento: todas están; se agregan `buzzer-active` y la resistencia (`resistor`, id nuevo).

Fichas en `piezas/<id>.json`: medidas, patitas, pines, colores, **fuentes** con la página, y
`estado` («con fuente» o «por verificar», con la lista de lo que falta confirmar). **No se abrieron
las hojas de datos en esta sesión:** las medidas son las de las hojas citadas tal como las conozco,
y por eso **todas** las piezas quedan «por verificar» (en un primer pase marqué el LED y la
resistencia «con fuente» y lo corregí: tampoco abrí esas hojas). Lo honesto es confirmarlas con la hoja delante (la ficha dice qué).

## 28A.1 Script y validador

- `scripts/pieza.py` (en Blender): lee la ficha y arma la pieza con formas genéricas (`caja`,
  `cilindro`, `capsula`, `tubo`, `plano`, `grupo`, `repetir` y el generador `protoboard`), materiales
  de `estilo/materiales.json` o propios, texturas dibujadas en la misma corrida (formas en píxeles y
  texto con `blf` sobre un `ImBuf`, con la fuente de Blender), las patitas como tubos y los nodos del
  contrato. Variantes por parámetros (`${color_hex}`, `${bandas.0}`, expresiones `${y_pcb+1.6}`,
  formas con `si`/`si_no`). Un valor en ohmios agrega las bandas (código de colores IEC 60062).
- `scripts/extras_pieza.py` pone los `extras` de cada nodo en el GLB (el exportador de Blender no
  guarda bien listas de objetos).
- `scripts/validar_pieza.py` comprueba el contrato (unidades, raíz sin giro, origen del cuerpo,
  pines contra `module.json` + netlist, rejilla de 2,54 mm, puntas dentro de la protoboard, `emit`
  con emissive 0, `anim` con eje y rango, `screen` con UV 0–1, la rejilla de la protoboard, los
  presupuestos y la licencia). Una pieza que falla no se entrega (`scripts/entregar.py` la rechaza).
- `scripts/pieza.sh <id> [variante]` hace todo en Docker (`banco-piezas-blender-*`).

### Checkpoint 1 — 2026-12-19
- Lote 1 construido, validado y **entregado** (copiado a `FirmLab/docs/claude/intercambio-28/piezas/`):
  `protoboard-830` (14 528 triángulos, 424 KB, textura 1024×340), `protoboard-400` (6 996, 222 KB),
  `led` y sus colores (386 triángulos, 14 KB), `resistor` 220 Ω, 1 kΩ y 10 kΩ (420, 17 KB),
  `button` (196, 15 KB), `potentiometer` (232, 16 KB).
- La protoboard: agujeros reales (una cuadrícula de quads alrededor de cada agujero, con paredes y
  fondo), canaleta hundida, serigrafía en una textura (letras, números, líneas roja y azul).

### Checkpoint 2 — 2026-12-19 (lote 2)
- Entregados y copiados a `intercambio-28/piezas/`: `ldr` (240 triángulos, textura 128 px de la cara),
  `buzzer-passive` y `buzzer-active` (276 y 248), `servo` (672; `anim:horn` y el cable de tres hilos con
  su conector hembra, los pines `GND`, `VCC`, `SIGNAL` en la boca), `hc-sr04` (552; de pie, los
  transductores a +z) y `keypad-4x4` (164; textura de 460×512 con las 16 teclas; `extras.teclas`
  con el centro de cada tecla y la fila y columna que une).
- Corrección: la marca «+» del zumbador activo quedaba tapada por el sello (a la misma altura).

## 28A.4 Lote 3

- `lcd-16x2` (866 triángulos): `screen:lcd` (plano de 64,5 × 16 mm con UV 0–1, material
  transparente), `emit:backlight` y los 16 pines del HD44780 hacia abajo (se pincha en la
  protoboard). Variantes `lcd-16x2-azul` (fondo azul) y `lcd-16x2-i2c` (adaptador PCF8574 debajo y
  sus 4 pines `GND`, `VCC`, `SDA`, `SCL` hacia −x; va suelta en la mesa).
- `jumper-pin` (84 triángulos): la punta macho de los cables, con `pin:TIP` y en `extras` el punto
  de donde sale el tubo del cable (`cable_desde`) y su radio. La 28B genera el tubo.
- El kit de Colegio no pide más piezas (ver 28A.0).

## 28A.5 Calidad, rendimiento y entrega final

**Presupuestos:** todas las piezas bajo 5 000 triángulos y 300 KB (la mayor, la LCD, 866 y 48 KB);
la protoboard de 830 en 14 528 y 424 KB (tope 20 000 y 800 KB); texturas de 128–512 px, y 1024 solo
en la serigrafía de las protoboards (1024×340 y 1024×676).

**Banco típico** (el Uno liviano, 23 434 triángulos; una protoboard de 830; 3 LED, 3 resistencias, un
botón y un potenciómetro; 20 cables, cada uno un tubo de 16 tramos × 6 lados y dos `jumper-pin`):
**48 008 triángulos**. Con las 8 piezas más pesadas del catálogo, 50 148. Tope: 150 000.

**Lámina** (`docs/lamina-28a.png`): todas las piezas a la misma escala, junto al Uno liviano, en una
sola escena de Cycles (`scripts/lamina.py`). La protoboard de 165 mm al lado del Uno de 68,6 mm, el
LED de 5 mm, el HC‑SR04 de 45 mm y la LCD de 80 mm se ven en proporción. El teclado queda cortado
abajo en la lámina (su cinta mide 85 mm); no afecta la revisión.

![lámina](lamina-28a.png)

## Resumen final

| Pieza | Tamaño (mm) | Triángulos | KB | Fuente | Estado |
|---|---|---|---|---|---|
| `button` | 6.0 × 11.0 × 8.2 | 196 | 14 | Omron | entregada; por verificar |
| `buzzer-active` | 12.0 × 15.6 × 12.0 | 248 | 11 | CUI Devices | entregada; por verificar |
| `buzzer-passive` | 12.0 × 14.6 × 12.0 | 276 | 14 | CUI Devices | entregada; por verificar |
| `hc-sr04` | 45.0 × 27.5 × 16.2 | 552 | 27 | Elecfreaks | entregada; por verificar |
| `jumper-pin` | 2.5 × 22.0 × 2.5 | 84 | 6 | Conector de crimpar de 2 | entregada; por verificar |
| `keypad-4x4` | 69.2 × 2.6 × 174.0 | 164 | 33 | Medidas habituales de los teclados de membrana 4×4 de 8 pines (sin hoja de fabricante; las fichas de los distribuidores dan 69 × 77 × 0 | entregada; por verificar |
| `lcd-16x2` | 80.0 × 17.4 × 36.0 | 866 | 48 | Hoja de datos de un módulo LCD 1602A con controlador HD44780 (por ejemplo | entregada; por verificar |
| `lcd-16x2-azul` | 80.0 × 17.4 × 36.0 | 866 | 48 | Hoja de datos de un módulo LCD 1602A con controlador HD44780 (por ejemplo | entregada; por verificar |
| `lcd-16x2-i2c` | 81.0 × 18.9 × 36.0 | 770 | 38 | Hoja de datos de un módulo LCD 1602A con controlador HD44780 (por ejemplo | entregada; por verificar |
| `ldr` | 5.1 × 12.1 × 5.1 | 240 | 11 | Senba Optical & Electronic | entregada; por verificar |
| `led` | 5.8 × 17.6 × 5.8 | 386 | 14 | Kingbright | entregada; por verificar |
| `led-blue` | 5.8 × 17.6 × 5.8 | 386 | 14 | Kingbright | entregada; por verificar |
| `led-green` | 5.8 × 17.6 × 5.8 | 386 | 14 | Kingbright | entregada; por verificar |
| `led-white` | 5.8 × 17.6 × 5.8 | 386 | 14 | Kingbright | entregada; por verificar |
| `led-yellow` | 5.8 × 17.6 × 5.8 | 386 | 14 | Kingbright | entregada; por verificar |
| `potentiometer` | 10.8 × 19.9 × 10.0 | 232 | 16 | Bourns | entregada; por verificar |
| `protoboard-400` | 82.6 × 8.5 × 54.6 | 6996 | 222 | BusBoard Prototype Systems | entregada; por verificar |
| `protoboard-830` | 165.1 × 8.5 × 54.6 | 14528 | 424 | BusBoard Prototype Systems | entregada; por verificar |
| `resistor` | 10.7 × 9.3 × 2.6 | 420 | 16 | Yageo | entregada; por verificar |
| `resistor-10k` | 10.7 × 9.3 × 2.6 | 420 | 17 | Yageo | entregada; por verificar |
| `resistor-1k` | 10.7 × 9.3 × 2.6 | 420 | 17 | Yageo | entregada; por verificar |
| `servo` | 78.4 × 29.3 × 11.8 | 672 | 29 | Medidas habituales de la clase de servos micro de 9 g (hoja del fabricante original no leída: module.json dice lo mismo) | entregada; por verificar |

**Lo que no se logró:**
- Las medidas no se confirmaron con las hojas de datos delante: todas las piezas van «por
  verificar», cada ficha dice qué confirmar.
- No hay variante de la protoboard con los rieles cortados entregada (el parámetro `cortado` existe).
- El lado plano del LED (cátodo) no se modela.

**Decisiones:**
- Decidí nombrar los pines como el netlist (`ANODE`/`K`, `SIGNAL`, `1`/`2`) y no como los ejemplos
  del documento (`anode`, `SIG`), porque el netlist es la única verdad de la 26; para cambiarlo,
  editar `pines` en la ficha y `netlist`/`fisicos` (el validador lo exige).
- Decidí agujeros con geometría real (cuadrícula de quads y paredes) en vez de instancias o un mapa
  de normales, porque cabe en el presupuesto (14 528 triángulos) y se ve bien de cerca sin
  depender del sombreado; para cambiarlo, `profundidad: 0` y quitar el objeto `:agujeros`.
- Decidí entregar GLB sin comprimir (sin gltfpack) porque son chicos (7–48 KB las piezas) y así los
  nombres y extras quedan tal cual; para comprimirlos, pasar `gltfpack -cc -kn -ke` y volver a correr
  `extras_pieza.py`.
- Decidí rieles continuos en la de 830 y alineados con las columnas, porque simplifica el calce; para
  cambiarlo, `cortado: true` o `primera_columna`/`pasos_desde_a` en la ficha.
- Decidí acortar el cable del servo a unos 45 mm y dejar la cinta del teclado en 85 mm, porque el
  servo va suelto junto a la protoboard; para cambiarlo, los `puntos` de `cable:*` en la ficha.
