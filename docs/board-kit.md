# The board kit

> **Resumen en español.** Un *kit de placa* describe una placa sin tocar código: una carpeta (o un
> ZIP) con `board.json`, `pins.csv` y la imagen de la placa vista desde arriba, más un modelo 3D,
> documentos e información de firmware y emulación si los hay. Se agrega de tres maneras: con el
> asistente `#/boards/new` (que revisa cada paso y guarda en el servidor o descarga el ZIP), con
> `POST /api/boards`, o copiándolo a `packs/boards/<id>/` en git. Según lo que traiga, la placa
> llega a uno de tres niveles: **Catálogo** (pines, imágenes, documentos), **Simulada** (además una
> UART de consola y un LED o un botón) o **Emulada** (además un emulador que soporte su MCU, con al
> menos un periférico probado). El ejemplo completo está en `packs/boards/_template/`. En un
> despliegue, quién puede agregar o quitar placas lo decide `BOARDS_EDITORS` (§8). Agregar una
> **familia de MCU** nueva sigue siendo tarea de desarrollo (§9).
>
> **¿Qué archivos necesitas antes de empezar?** [`archivos-de-una-placa.md`](archivos-de-una-placa.md):
> diseño, STEP, imagen y licencias, y cómo sacar de un diseño de Eagle o Fusion el borrador del kit
> (`tools/kit/eagle_kit.py`) y el modelo 3D con sus etiquetas (`tools/board3d/step_board.py`). Ejemplo: la IM-V2.

This is the reference for the kit format, the checks it goes through and how the platform uses
it. The format is defined once, in `packages/pack-schema/src/kit.ts` (JSON Schema:
`packages/pack-schema/schema/board-kit.schema.json`); the API repeats the same checks in Python
(`apps/api/firmlab_api/boards/kit.py`), and `packages/pack-schema/fixtures/kit-cases.json`
holds the cases both must agree on.

## 1. Support levels

| Level | The kit has | What the reader gets |
|---|---|---|
| **Catalog** | `board.json`, `pins.csv`, a top-view picture, documents | The board in the gallery, its pinout, its picture, a 3D model (its own or a generic one), its documents |
| **Simulated** | Catalog + a console UART + an on-board LED or button (`onboard[]`) | Marked as simulated; the labs' behavioural simulators can drive its LED, button and console |
| **Emulated** | Simulated + `toolchains[]` + an `emulator` section whose engine supports the board's MCU, with at least one peripheral tested as `ok` | Marked as emulated; its firmware can run in the emulator |

The level is computed, never declared: `levelOf()` in `kit.ts`. The wizard's Review step shows the
level a kit reaches and what the next level still needs.

A board added from a kit has **no lessons of its own**: its page says so and links to the boards
the labs were written for. Writing labs for a board is a developer task (see
`docs/agregar-una-placa.md`).

## 2. What a kit looks like

```
my-board/
├── board.json        identity, headers, on-board hardware, files, firmware, emulator
├── pins.csv          one line per physical pin
├── images/top.png    the top view (required)
├── images/bottom.png optional
├── models/board.glb  optional 3D model (GLB, or STEP/WRL converted on upload)
└── docs/…            optional documents whose licence allows sharing them
```

Start from `packs/boards/_template/`: a made-up ESP32-S3 sensor node that reaches **Emulated**.
`pins-template.csv` there is an empty pin list with the right columns (it is not part of the kit:
leave it out of the ZIP). Folders whose name starts with `_` are never loaded as boards.

To make a ZIP of the template: `cd packs/boards/_template && zip -r ../../../my-kit.zip board.json pins.csv images`.

## 3. `board.json`

Start the file with `"$schema": "../../../packages/pack-schema/schema/board-kit.schema.json"` so
editors validate and complete it.

| Field | Required | What it is |
|---|---|---|
| `kit` | yes | The format version: `1` |
| `id` | yes | Lowercase letters, digits and dashes, 2–48 characters. Becomes `#/boards/<id>`. Must not be taken by a pack or another kit; `new`, `template` and `_template` are reserved |
| `name`, `vendor`, `revision` | yes | As printed on the board or its manual |
| `type` | yes | `devboard` (a commercial development board) or `custom` (your own PCB) |
| `mcu` | yes | An MCU pack id in `packs/mcus/` (`esp32s3`, `stm32g474`). See §9 |
| `description` | yes | One or two sentences |
| `dimensions` | yes | `{ "width": mm, "height": mm }` of the PCB outline |
| `license` | yes | Licence of the kit's own files (picture, model, pin list), as an SPDX id: `CC-BY-4.0`, `MIT`… |
| `authors` | no | **Names only.** An entry with `@` is refused: kits never carry e-mail addresses |
| `headers[]` | yes | The connectors (§3.1) |
| `onboard[]` | no | LEDs, buttons, console UART, crystals, sensors (§3.3) |
| `images` | yes | `top` (required) and `bottom`, each `{ "file", "license" }` (§3.4) |
| `model` | no | `{ "file", "license", "frame"? }`, GLB, STEP or WRL (§3.4). `frame: "board"` says the model is drawn in the board frame (mm, origin at the PCB centre, top face at y = 0, x along the board): it is only scaled, so `anchor` values in mm land exactly on it. Without it the viewer fits the model to `dimensions`, and anchors are approximate |
| `anchors[]` | no | `{ part, label, at: [x, y, z] }` in mm: where callouts point on the 3D model. Accepted and validated; not drawn yet for kits (packs' callouts use `parts[].anchor`) |
| `documents[]` | no | §3.5 |
| `toolchains[]` | for Emulated | §3.6 |
| `emulator` | for Emulated | §3.6 |

### 3.1 Headers

Each row of pins on the PCB:

```json
{ "id": "J1", "rows": 1, "pitch_mm": 2.54, "side": "top", "position": { "x": 13.57, "y": 2.54 } }
```

- `id`: as on the silkscreen; `pins.csv` refers to it.
- `rows`: 1 or 2. `pitch_mm`: usually 2.54 or 2.0.
- `side`: the board edge the header runs along: `left`, `right`, `top`, `bottom`. The 2D pinout
  draws `left` and `top` headers on its left column, `right` and `bottom` on its right.
- `position`: pin 1, in mm from the PCB's top-left corner.
- Direction: the pins of a `top` or `bottom` header run in +x (left to right, seen from above)
  from pin 1; those of a `left` or `right` header run in +y (downwards). A two-row header numbers
  its pins with `row` and `col` in `pins.csv`. The pinout lists a column's headers in the order
  they appear in `board.json`: on the Arduino Uno, the left column is `DIGITAL8` (SCL, SDA, AREF,
  GND, D13…D8) and then `DIGITAL0` (D7…D0).

Every header needs at least one pin in `pins.csv`, including its pin 1.

### 3.2 `pins.csv`

One line per physical pin, UTF-8, comma-separated (a semicolon-separated file from a spreadsheet in
a comma-decimal locale is accepted too). The first line names the columns:

| Column | Required | What it is |
|---|---|---|
| `header` | yes | A header `id` from `board.json` |
| `position` | yes | 1, 2, 3… along the header (pin 1 is the one in `position`) |
| `row`, `col` | no | For two-row headers: the row (1 or 2) and the column |
| `label` | yes | What the silkscreen says: `3V3`, `GND`, `D13`, `SDA` |
| `mcu_pin` | for `io` | The MCU pin, as the MCU pack names it: `GPIO4`, `PA5`. Must exist in the MCU pack |
| `type` | yes | `io`, `power`, `gnd`, `nc`, `reset` or `boot` |
| `voltage` | no | A number, in volts |
| `notes` | no | Free text: what is wired to it |

At most 400 pins. Every problem is reported with its line number (line 1 is the column names), at
the wizard's **Pins** step. Pins marked `reset`/`boot` and MCU pins with a caution in the MCU pack
(strapping pins, flash pins) are drawn as "avoid" in the pinout.

### 3.3 On-board hardware (`onboard[]`)

```json
{ "kind": "led", "label": "LED1", "pin": "GPIO5", "active": "high", "color": "green" }
{ "kind": "led", "pin": "GPIO48", "active": "high", "protocol": "ws2812" }
{ "kind": "button", "label": "SW1", "pin": "GPIO4", "pull": "up", "active": "low" }
{ "kind": "console", "peripheral": "UART0", "tx": "GPIO43", "rx": "GPIO44", "via": "usb-uart" }
{ "kind": "crystal", "frequency_hz": 40000000 }
{ "kind": "sensor", "name": "BMI270", "bus": "i2c", "pins": ["GPIO8", "GPIO9"], "address": "0x68" }
```

Every pin must exist in the MCU pack, and a console's `peripheral` must be one of the MCU's
peripherals (`UART0`, `LPUART1`…). `via` is how the console reaches the computer: a USB-UART bridge,
the MCU's native USB, or a header.

### 3.4 Pictures and 3D model

- **Top view: required.** PNG, JPEG or SVG; a raster picture must be at least **1200 px** on its
  long side; up to 10 MB. The size is measured in the browser and again on the server.
  An SVG with scripts, event handlers, `foreignObject`, `javascript:` links or entities is refused.
- **Bottom view:** optional, same rules.
- **3D model:** optional; GLB up to **20 MB**. A STEP (`.step`, `.stp`) or WRL file is converted to
  GLB on the server when the board is saved (KiCad places it on a board of `dimensions` and exports
  it). Without a model the platform draws a generic board of the kit's size with its headers.
- Every picture and model carries its own `license`.

### 3.5 Documents

```json
{ "title": "ESP32-S3 Series Datasheet", "kind": "datasheet", "url": "https://…",
  "license": "© Espressif Systems. Link only.", "redistributable": false }
```

`kind`: `datasheet`, `schematic`, `manual` or `other`. A document needs a `url`, a `file`, or both.
**A file is only kept when its licence allows sharing it** (`"redistributable": true`); a
vendor datasheet without such a licence stays a link (`document-not-shareable` otherwise).
Files: PDF, PNG, JPEG, SVG, TXT or MD, up to 20 MB each.

### 3.6 Firmware and emulation

```json
"toolchains": [
  { "kind": "pio-arduino", "board": "esp32-s3-devkitc-1" },
  { "kind": "esp-idf", "target": "esp32s3" },
  { "kind": "stm32-hal", "linker": "STM32G474RETX_FLASH.ld", "flash_kb": 512, "ram_kb": 128 }
],
"emulator": {
  "engine": "qemu-esp32s3",
  "console": "UART0",
  "peripherals": { "uart0": "ok", "gpio": "ok", "i2c0": "partial" }
}
```

- `engine` must be the emulator the MCU pack names (`qemu-esp32s3` for the ESP32-S3,
  `renode-stm32g474` for the STM32G474, `avr8js` for the ATmega328P). `avr8js` runs in the
  reader's browser (a Web Worker) on the Intel HEX the runner compiles; the others run on the
  runner's server. `machine` (optional) is a Renode platform file when the
  board is not the MCU's reference board.
- `console` is one of the `console` entries in `onboard[]`.
- `peripherals`: what was **actually tried** in the emulator: `ok`, `partial`, `blocks`, `missing`.
  Only `ok` counts, the same rule the packs follow. Do not mark `ok` without having run it.

## 4. Limits and safety

A kit is untrusted input. The API refuses, before writing anything:

- uploads over 25 MB, more than 60 files, more than 64 MB unpacked;
- paths that leave the kit (`..`, absolute paths, `~`), symbolic links;
- file types a kit cannot have (anything but JSON, CSV, the picture, model and document types);
- unsafe SVGs (see §3.4).

Nothing in a kit is ever executed. Stored files are served with `Content-Security-Policy: sandbox`,
`X-Content-Type-Options: nosniff`, and only from inside their board's folder.

## 5. Adding a board

**With the wizard** (`#/boards/new`, the "Add a board" card in the gallery). Seven steps: Basics,
Pins, On-board hardware, Visuals, Documents, Firmware & emulation, Review. A kit ZIP can be loaded
in the first step to start from it. Problems appear at their step once you leave it, and all of
them on loading a ZIP. Review shows the level, what the next level needs, and:

- **Save the board** (only for those allowed to, §8): the API checks it again and keeps it;
- **Download the kit (ZIP)**: always; the ZIP can be sent to whoever maintains the site, or
  committed as a pack.

**With the API** (§7): `POST /api/boards` with the ZIP.

**In git:** unzip it into `packs/boards/<id>/` (the folder name is the id). Boards in git are
loaded at build time and can have lessons; see `docs/agregar-una-placa.md`.

### 5.1 A kit in git with lessons: `platform.json`

A kit in git is the same `board.json` + `pins.csv` + pictures the wizard writes (`"kit": 1`). What
only a board in git can add goes in a `platform.json` next to it (schema: `PlatformExtrasSchema`
in `packages/pack-schema/src/platform.ts`):

```json
{
  "display": { "short": "Uno R3", "variant": "ATmega328P · 16 MHz · 5 V", "family": "Arduino" },
  "tracks": ["arduino"],
  "parts": [{ "id": "atmega328p", "part": "atmega328p" }],
  "firmware": { "pack": "arduino-uno-r3", "platformioBoard": "uno" }
}
```

- `tracks`: the lesson tracks the board appears in (`TRACK_IDS`).
- `parts`: the callouts drawn on the 3D model; each name lives in the "home" catalogue
  (`board.parts.<id>`, so ids are unique across boards). A part without `anchor` takes the kit's
  anchor with the same `part` id.
- `firmware`: the folder in `packs/firmware/` with its PlatformIO project and labs.

Without `platform.json` a kit in git is a board with no lessons, exactly like one saved through
the wizard. **Worked example: `packs/boards/arduino-uno-r3/`** (Etapa 11.1): the kit (five headers,
the LED L on PB5, USART0 through the ATmega16U2), its `platform.json`, a 3D model made from
Arduino's own design files (`tools/board3d/uno-oficial.sh`, Etapa 25: KiCad's official 3D
library on the official board, CC BY-SA 4.0, its notice in `model.notice`) with named parts and
anchors, and the five labs in
`packs/firmware/arduino-uno-r3/labs/`.

## 6. Problem codes

Each problem has a stable code (`kit.issues.<code>` in the web's catalogues), the field or CSV line
it is in, and the wizard step it belongs to.

| Code | Step | Meaning |
|---|---|---|
| `schema` | any | A field is missing or has the wrong shape |
| `id-taken` | Basics | Another board already has this id |
| `unknown-mcu` | Basics | No MCU pack with that id |
| `duplicate-header`, `header-empty`, `header-no-pin-1` | Pins | Header declarations vs `pins.csv` |
| `csv-columns`, `csv-too-long` | Pins | The CSV's columns or size |
| `pin-unknown-header`, `pin-position`, `pin-label`, `pin-type`, `pin-io-unmapped`, `pin-unknown-mcu-pin`, `pin-duplicate`, `pin-voltage` | Pins | One line of `pins.csv` |
| `onboard-unknown-pin`, `onboard-unknown-peripheral` | On-board hardware | A pin or peripheral the MCU does not have |
| `file-missing`, `file-type`, `file-too-large`, `image-too-small`, `file-unused`, `kit-too-large` | Visuals | Files |
| `document-empty`, `document-not-shareable` | Documents | §3.5 |
| `emulator-unsupported`, `emulator-console` | Firmware & emulation | §3.6 |
| `svg-unsafe`, `board-json` | Visuals, Basics | Found by the server only |

The API also refuses whole uploads with `detail`: `not_zip`, `unsafe_path`, `too_large`,
`too_many_files`, `file_type`, `no_board_json` (422), `id_taken` (409), `model_convert_failed`,
`boards_read_only` (403).

## 7. API

| Request | Answer |
|---|---|
| `GET /api/boards` | `{ boards: [{ id, board, pinsCsv, files, level, added }], canEdit }` |
| `GET /api/boards/{id}` | One board, same shape |
| `GET /api/boards/{id}/files/{path}` | One of its files |
| `POST /api/boards` (multipart, field `file`: the ZIP) | 201 and the board; 422 `{ detail: "invalid_kit", issues: [{ step, code, field, line?, params, message }] }` |
| `DELETE /api/boards/{id}` | 204 |

`POST /api/boards/from-kicad` (a board straight from a KiCad project) is not implemented.

Boards are kept in `.cache/boards/<id>/` (outside git) in development, and in the same folder of
the server's checkout in a deployment; `make backup` includes it.

## 8. Who may add and remove boards

`BOARDS_EDITORS` on the API:

| Value | Who |
|---|---|
| `open` | Anyone (the default in development) |
| `off` | Nobody: the wizard only downloads kits (the default in `.env.deploy.example`) |
| `teachers,admins` | Only those whose login groups include one of these (needs `AUTH=oidc`) |

With `AUTH=oidc`, oauth2-proxy passes the user's groups (`OIDC_GROUPS_CLAIM`, `groups` by default;
the provider must send them, sometimes only with an extra scope in `OIDC_SCOPE`) to the API in
`X-Auth-Request-Groups`; Caddy drops any such header the browser sends. `make deploy-config`
refuses a deployment without `BOARDS_EDITORS`, `open` without login, and groups without OIDC.
Reading boards is open to whoever can reach the site.

## 9. MCU packs (developer task)

A kit names an MCU by its pack id; it cannot add one. An MCU pack is `packs/mcus/<id>/mcu.json`
(schema: `packages/pack-schema/schema/mcu.schema.json`) with:

- identity: `id`, `name`, `vendor`, `family`, `core`, `maxClockMHz`, `memory`, `package`;
- `pins[]`: every pin a board can wire, with its `functions` and an optional `caution`
  (strapping, flash, debug pins). Board kits are checked against this list;
  `functionsComplete: false` when the alternate functions are only partly listed;
- `peripherals[]`: `{ instance, kind }` (`UART0`, `LPUART1`…): console UARTs are checked against it;
- `emulator` (optional): `{ engine }`, the emulator package that runs it. Without one, boards with
  this MCU reach Simulated at most;
- `documents` (datasheets and reference manuals, links only) and `toolchains`.

Adding a family also means: a firmware pack and a build image (`packs/firmware`, the runner), an
emulator package if there is one, and, for an interactive chip atlas, `chip.json`. Every
`board.json` in `packs/boards` may only name pins its MCU pack has (`packs.test.ts`).
Every pack in the repository has a `chip.json` since Etapa 13.9: `esp32s3` (complete; its
`mcu.json` is generated from it), `atmega328p`, `stm32g474` (52 LQFP64 I/Os; alternate functions
partly listed, `functionsComplete: false`), `bcm2712` (the Pi 5; the header GPIO is RP1's) and
`rp3a0`. A chip's `about.docs` names the documents its citations point at. A board whose MCU has no
`chip.json` gets the MCU sheet (`McuSheet`, from `mcu.json`) instead.

## Model frames, fallbacks and anchors in the model

A pack's `model3d` can be `{ "src", "frame"?, "fallback"? }`:

- `frame: "board"`: as for kits above (the course's models and the Raspberry Pi 5 CAD model use it).
- `fallback`: a second GLB, shown when `src` fails to load (the Raspberry Pi 5 falls back from the
  manufacturer's CAD model to the course's drawn one).
- A GLB can carry empty nodes `anchor:<part id>` with `extras.lights: ["part:<node>", …]`: the viewer
  puts each callout's point on that node and lights those components. Those nodes win over
  `parts[].anchor`, so the point always belongs to the model actually shown. The pack tests check
  that `board.json` and the shown model agree, and that a fallback stays within 3 mm.
- `?calibrate` on a board page (development builds only) opens the calibration panel: click the
  model, place a part's point, export the points as JSON for `parts[].anchor`.

See [3d-board-audit.md](3d-board-audit.md) for the state of each course board.
