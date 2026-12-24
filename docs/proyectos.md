# Proyectos: conexiones, netlist y esquemático

Cómo se conectan las piezas en FirmLab, qué es la fuente de verdad y qué convenciones sigue el
esquemático. Vale para Proyectos (Universidad), las secciones «Conexión» de los labs y Colegio:
los tres usan el mismo motor (Etapa 26).

## 1. Una sola fuente de verdad

Un proyecto guarda solo lo que el estudiante decidió (`domain/integration.ts`, esquema 4; el 4 agrega el `bench` opcional de la Etapa 28B, ver `docs/colegio.md`):

- las **placas** y los **enlaces** entre ellas (bus y cables);
- las **piezas**, con el pin de la placa que usa cada señal, su dirección I²C y sus opciones: la
  resistencia del LED, el pull-up del pulsador, el divisor y la fuente;
- si cada placa lleva **pull-ups de I²C** (`pullups`);
- y, aparte, **dónde está cada bloque en cada vista** (`layout`), solo la posición.

El **netlist** (`domain/schematic/netlist.ts`) **se deriva** de eso cada vez y no se guarda. Desde
él salen:

- el diagrama de bloques;
- el esquemático y sus exportaciones (SVG, PDF, `.net`, `.kicad_sch`);
- el montaje 3D;
- la lista de piezas;
- las comprobaciones;
- el código generado.

Ninguna vista guarda conexiones propias.

Los proyectos guardados antes de la Etapa 26 (esquema 2) se migran al abrirlos (zod, con prueba en
`integration.test.ts`); los `.firmlab.json` exportados también.

## 2. Cómo se conecta

### Por bus, no pin a pin

«Agregar y conectar» (`domain/connections/autowire.ts`) elige cada pin con `pinChoices`, que
califica cada pin para cada función:

| Nivel | Cuándo |
|---|---|
| **mejor** | El pin del bus por defecto de la placa (`buses.ts`, con fuente para cada placa), o una línea compartida de un bus que ya existe (SDA, SCL, MOSI, MISO, SCK) |
| **sirve** | Un pin libre que hace la función. Primero los que no son de ningún bus, para que un LED no le quite el SDA al I²C |
| **evitar** | Pines de arranque, JTAG o reservados por el kit, y funciones que el pack de la MCU no confirma |
| **no** | Ocupado por otra pieza, sin la función, o un pin que no es de E/S (NC, IOREF, AREF, VIN, los contactos de un relé) |

Cada pin muestra por qué está en su nivel. El bus del kit gana aunque el chip pida evitar ese pin:
en la IM-V2, el SDA de los sensores es GPIO42, que también es un pin de JTAG.

### Reglas por bus

- **I²C** comparte SDA y SCL; cada pieza recibe la primera dirección libre de las que admite. Las
  pull-ups de 4,7 kΩ se agregan solas, salvo que la placa ya las tenga (las Pi: 1,8 kΩ) o que el
  estudiante las quite (`pullups`).
- **SPI** comparte MOSI, MISO y SCK, y cada dispositivo recibe un **CS distinto**, en un pin libre.
- **UART** es punto a punto, con los cables **cruzados** (TX→RX). Un TX con TX es un error con
  «Arreglar».
- Un **enlace entre placas** por I²C o SPI usa las líneas del bus: una pieza puede sumarse a ese bus.

### Alimentación y protección

Los rieles 3V3, 5V y GND salen solos:

- Las piezas van al riel lógico de su placa: 5 V en el Uno y 3,3 V en las demás.
- Una pieza de 5 V en una MCU de 3,3 V ofrece, con un clic, un divisor o un adaptador de nivel, que
  quedan como componentes reales.
- El LED lleva su resistencia: la serie E12 calculada para 5 mA (270 Ω a 3,3 V, 680 Ω a 5 V), o la
  que se elija. En Colegio es de 220 Ω, la del kit.
- El servo toma su propia fuente de 5 V.

### Comprobaciones

`domain/project-wiring.ts` revisa:

- pines que no existen o que no sirven para la función;
- pines ocupados y CS repetidos;
- direcciones I²C repetidas;
- sobretensión y alimentación;
- UART sin cruzar;
- un I²C sin pull-ups.

Cada aviso que tiene arreglo trae el botón «Arreglar» (`connections/fixes.ts`).

## 3. Convenciones del esquemático

### Unidades y hoja

- La unidad es 0,127 mm (5 mil). La rejilla es de 1,27 mm (10 u) y los pines van cada 2,54 mm.
- La hoja es A4, A3, A2 o A1 apaisada: la más chica que contiene el dibujo. En el teléfono es
  vertical.
- Lleva marco y un rótulo con el nombre del proyecto, la fecha del último cambio, la revisión (los
  incrementos guardados más uno), el tamaño de la hoja y «FirmLab».

### Símbolos propios

Los símbolos son dibujos de FirmLab (`schematic/symbols.ts`). No se copia ningún símbolo de la
librería de KiCad, que es CC-BY-SA.

- **MCU:** la alimentación arriba, GND abajo, los buses a la derecha y los GPIO a la izquierda;
  cada pin con su nombre y su posición en el conector.
- **Raspberry Pi:** el cabezal de 40 pines, con los pines sin usar marcados como no conectados.
- **Sensores:** sus pines con los nombres de la hoja de datos.
- **Pasivos estándar:** resistencias, LED, pulsador, potenciómetro, LDR y adaptador de nivel.

### Conexiones

- Símbolos de alimentación y GND en cada bloque.
- **Etiquetas de red** en vez de cables largos. Las redes se nombran como en KiCad: `+3V3`, `GND`,
  `SDA`, `CS_<PIEZA>`; con dos o más placas llevan el prefijo de la placa (`A1_SDA`).
- Cables cortos y ortogonales sobre la rejilla; un punto en cada unión; texto siempre horizontal.

### Disposición

- Un **bloque por dispositivo**, con su título («U1 BME688») y su dirección I²C o su CS.
- La disposición es propia y determinista (`schematic/layout.ts`): las piezas de GPIO a la
  izquierda de la placa, las de bus a la derecha y las pull-ups arriba; cada placa en su panel.
- El mismo proyecto da siempre el mismo archivo.

### Calidad, como pruebas

`schematic/quality.ts` exige, en los 6 proyectos de referencia (`schematic/reference.ts`), en los
ejemplos y en los 33 montajes de labs:

- 0 solapes, 0 textos tapados y 0 cruces;
- 0 puntos fuera de la rejilla y nada fuera del marco;
- que la conectividad que se lee del dibujo sea igual al netlist.

### KiCad

- El `.kicad_sch` usa el formato de KiCad 9 (20250114), que KiCad 10 abre, con los símbolos
  embebidos (`firmlab:<id>`).
- `PWR_FLAG` aparece solo en el archivo de KiCad, para que el ERC sepa quién alimenta cada riel.
- `tools/schematic/kicad-check.sh` corre `kicad-cli sch erc` en Docker (`kicad/kicad:10.0.8-full`)
  y compara el netlist que exporta KiCad con el de FirmLab
  (`tools/schematic/compare_netlists.py`). Hoy: 22 de 22 con 0 errores y netlist idéntico.

## 4. Edición

- Un bloque se elige tocándolo y se mueve **arrastrándolo** o con las **flechas** (con Mayús, más
  lejos).
- La posición se guarda como desplazamiento en `layout.schematic` y no mueve a los demás bloques.
- **«Ordenar»** vuelve a la disposición automática.
- **Deshacer y rehacer** (botones, Ctrl+Z, Ctrl+Mayús+Z y Ctrl+Y) cubren todo cambio del proyecto.
- **Selección sincronizada:**
  - Una pieza elegida se marca en el diagrama, el esquemático, el 3D, la lista de piezas y el
    código.
  - Una red se elige tocando un cable o una etiqueta, o con el selector «Red».
  - En «Código» se listan las líneas que usan sus pines: las constantes del mapa de pines y las
    etiquetas de los pines (`connections/code-lines.ts`).
- Al pasar el mouse por una red se ven sus pines y su voltaje.
- El zoom y el desplazamiento quedan dentro de la hoja; en el teléfono, con dos dedos.

## 5. Labs y Colegio

- Cada lab con montaje lo declara como un proyecto (`content/lab-assemblies.ts`):
  - SEN-01…06, OBJ-01…06 y COL-01…14;
  - 02, 03, UNO-03…05, RPI-21 y RPI-BME;
  - R1 (la pantalla y el lector RC522) y RPI-22 (el MCP3008), desde la Etapa 27;
  - las cuatro guías de varias placas (`features/integration/guides.ts`).
- Su sección «Conexión» muestra el diagrama, el esquemático y la lista de piezas en solo lectura,
  y el botón «Abrir como proyecto».
- Los labs con cableado pero sin montaje están en `LABS_WITHOUT_ASSEMBLY`, y una prueba mantiene
  la lista exacta. Son de Wi-Fi e IoT (la conexión es la red), o usan piezas que el catálogo aún no
  tiene (INMP441, MAX98357A), o periféricos internos (STM32, ESP-IDF), o son los sistemas SYS-01…06
  (su planta es un modelo, no una pieza del catálogo).
- **Colegio** muestra el diagrama de cableado y el 3D.
  - En «Crea», cada pieza se conecta sola a un pin simple del Uno, y lo que la protege se explica
    en simple («Lo que cuida tu circuito»).
  - El esquemático es opcional, en «Ver esquema», con cada símbolo explicado sin jerga.

## Esquemático primero y «Así se verá armado» (Etapa 28B)

En Proyectos y en la Conexión de los labs, la vista principal es el esquemático. A su lado va el
banco automático del mismo circuito (`features/bench/BenchReference.tsx`, `domain/bench/layout.ts`):
solo lectura, con la selección sincronizada y «Agrandar». Aparece cuando el circuito tiene una sola
placa con sus pines listados (`pins.csv`); con varias placas, el 3D sigue en la pestaña «En 3D».
La disposición es determinista: la misma entrada da el mismo banco, y las pruebas comprueban en
todos los montajes que el banco conecta exactamente lo que dicen los pines (`bench.test.ts`).
