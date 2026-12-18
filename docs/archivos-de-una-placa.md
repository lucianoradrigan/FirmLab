# Qué archivos reunir para agregar una placa

Esta guía responde una pregunta previa a [`board-kit.md`](board-kit.md) y
[`agregar-una-placa.md`](agregar-una-placa.md): **qué tiene que tener a mano** quien quiere sumar
una placa a FirmLab, y cómo se convierte cada archivo en el kit. El ejemplo completo es la
**IM-V2** de InertialMetrics (`packs/boards/im-v2/`), que se armó así a partir de lo que entregó su
diseñador.

## 1. La lista

| Archivo de origen | ¿Obligatorio? | Para qué sirve | En la IM-V2 |
|---|---|---|---|
| **Diseño de la PCB**: el esquemático y la placa (Eagle `.sch` + `.brd`, Fusion `.f3z`, KiCad `.kicad_sch` + `.kicad_pcb`) | Muy recomendable | De él salen el tamaño de la placa, qué pin del MCU va a cada conector (`pins.csv`), los LEDs, botones y sensores (`onboard`) y la vista superior | `Imv2.f3z` (Fusion 360). Dentro están el `.sch` y el `.brd` en XML de Eagle |
| **Modelo 3D** (STEP `.step`/`.stp`) | Recomendable | El explorador 3D de la placa y los puntos que señalan cada componente. **Sin STEP**, el diseño de la PCB alcanza: KiCad le pone los modelos de su librería oficial (§5) | `Imv22.step`, 66 MB, 212 piezas con su referencia (`XDCR_BMI270:U11`) |
| **Foto o imagen de la cara superior** (PNG o JPEG ≥ 1200 px, o SVG) | Sí, si no hay diseño | `images.top`. Con el diseño, se genera un SVG | Se generó `images/top.svg` desde el `.brd`. El `imv2.png` del paquete es el **esquemático** como imagen, no una foto |
| **Lista de pines de los conectores** | Sí, si no hay diseño | `pins.csv` | Se generó desde el `.brd` y se corrigió a mano (§3) |
| **Hojas de datos** (MCU, módulo, sensores) | No | `documents[]`, solo como enlaces si su licencia no permite copiarlas | Enlaces a Espressif y onsemi |
| **Licencia y autores** de cada archivo | **Sí** | `license` y `authors` del kit, de la imagen y del modelo. Sin ella el kit no se publica | © InertialMetrics, publicado con su autorización (2026-12-14) |
| **Qué se probó en la placa real** | No, pero vale mucho | Que la simulación se parezca al hardware: direcciones I²C, LEDs, tiempos (ver [`fidelidad.md`](fidelidad.md)) | El banco confirmó I²C (GPIO42/2), SPI (21/38/47) y las direcciones 0x14, 0x18, 0x44, 0x68 y 0x76 |

Los originales (STEP, `.f3z`, `.brd`) **no entran al repositorio**: el kit lleva solo lo que se
genera de ellos, con la licencia que diga su dueño.

## 2. Del diseño al kit, paso a paso

Con un diseño de Eagle o Fusion (para KiCad, `docs/kicad.md`):

```sh
# 1. Sacar el .brd y el .sch del archivo de Fusion (un ZIP de ZIPs)
mkdir f3z && cd f3z && unzip ../Placa.f3z && for f in *.fbrd *.fsch; do mkdir -p "x-$f" && (cd "x-$f" && unzip -q "../$f"); done
find . -name 'ExtFile*.brd' -o -name 'ExtFile*.sch'

# 2. Borrador del kit: pins.csv, headers.json, parts.json, top.svg, mcu-pins.csv y report.md
python3 -I tools/kit/eagle_kit.py <placa.brd> --sch <placa.sch> --mcu esp32s3 --mcu-ref U1 \
    --alias TXD0=GPIO43,RXD0=GPIO44 --headers J9,J15,J16 --out borrador/

# 3. El modelo 3D, en el marco de la placa, y los puntos de cada componente
tools/board3d/cad.sh inspect placa.step inspect.json
tools/board3d/cad.sh convert placa.step raw.glb 0.2 0.5
python3 -I tools/board3d/step_board.py anchors inspect.json callouts.json anchors.json --board Board
python3 -I tools/board3d/step_board.py place raw.glb inspect.json placed.glb --board Board \
    --callouts callouts.json --anchors anchors.json
npx gltfpack@1.1.0 -i placed.glb -o board.glb -cc -kn -ke -km -si 0.35 -se 0.0005
python3 -I tools/board3d/step_board.py stamp board.glb inspect.json --board Board

# (Etapa 19) El board.glb de la IM-V2 publicado lleva además materiales rediseñados (misma geometría):
# rehacerlo con estos pasos devuelve los materiales del CAD.

# 4. La imagen de la portada, desde el propio explorador 3D (con la web corriendo)
tools/board3d/renders.sh http://localhost:<puerto> <id>
```

`callouts.json` dice qué componentes señala cada etiqueta: `{ "imv2-imu": ["U11", "A1"], … }`.
Con `--callouts`, el GLB lleva para cada etiqueta un nodo `anchor:<id>` con la lista de sus
componentes. Al elegir la etiqueta, esos componentes se pintan del color de las etiquetas y el resto
de la placa se atenúa. En una placa con más de 8 etiquetas solo se dibuja la línea de la elegida, y
el modelo queda a la vista mientras bajan las tarjetas.
Un componente sin modelo en el STEP (en la IM-V2, el ADXL1005) toma su lugar de `parts.json`.

## 3. Lo que hay que revisar a mano

El borrador adivina a partir de los nombres de las redes. Revisa siempre:

- **Tipos de pin.** `GND…` es `gnd`, `3V3`, `5V`, `PWR_IN`… son `power`, y una red que llega al MCU es `io`.
  Lo demás queda `nc`, con una nota de adónde va; en la IM-V2, la celda de carga va al AD7794 y el relé a su bornera.
- **Resistencias en serie.** Un pin que llega al MCU por una resistencia de hasta 1 kΩ se asigna a
  ese GPIO, con la nota «through R40 (1k)». Las que van a tierra o a alimentación (pull-downs) no cuentan.
- **Nombres que el esquemático da distinto.** El ESP32 llama `TXD0`/`RXD0` a GPIO43/44: van en `--alias`.
- **Lo que el borrador no ve.** Pines que pasan por un expansor (en la IM-V2, el relé y los CS del
  SPI salen del FXL6408), el lado de cada conector y los LEDs de ánodo común (activos en bajo).
- **Que el diseño sea el de tu placa.** El diseño de la IM-V2 dice ESP32-S3-WROOM-2-N32R8V (32 MB
  de flash octal). La unidad del banco tiene 16 MB de flash quad, y su LED no encendió en GPIO4–6.
  Si hay diferencias, anótalas y verifica en la placa antes de enseñar con ella.

## 4. La IM-V2 como ejemplo

| Archivo del kit | De dónde salió |
|---|---|
| `board.json` | Identidad y descripción a mano; `dimensions` (90,17 × 84,96 mm), `headers` y `onboard` del `.brd`/`.sch`; `anchors` de `step_board.py anchors` |
| `pins.csv` | `eagle_kit.py`, con etiquetas y notas corregidas según el esquemático |
| `platform.json` | Nombres para la portada y las 20 etiquetas del explorador 3D (sus textos están en `locales/*/home.json`, `board.parts.imv2-*`) |
| `images/top.svg` | `eagle_kit.py` (contorno, pads, serigrafía y referencias) |
| `models/board.glb` | El STEP, con `step2glb.py` y `step_board.py place`, y luego `gltfpack`: 19,5 MB → 1,6 MB |
| `apps/web/src/assets/board-renders/im-v2.webp` | `renders.sh … im-v2` |

Nivel que alcanza: **Simulada** (consola USB y UART0, LED RGB y botón BOOT). Para **Emulada** falta
probarla en el emulador `qemu-esp32s3` y marcar como `ok` solo lo que funcione.

## 5. Sin STEP: el diseño de la PCB y la librería 3D de KiCad (Etapa 25)

El Arduino Uno R3 no tiene STEP oficial, pero Arduino publica su diseño (Eagle, CC BY‑SA 4.0).
`tools/board3d/uno-oficial.sh` muestra el camino, que sirve para cualquier placa con diseño:

1. KiCad 10 importa el `.brd` (`kicad-cli pcb import --format eagle`);
2. `uno_kicad.py place` asigna a cada huella el modelo 3D de la librería oficial de KiCad que mejor
   calza con sus pads (la tabla `CANDIDATES` dice qué modelos probar para cada paquete);
3. `kicad-cli pcb export step` y, desde ahí, el mismo camino que un STEP (§2): `step_board.py`,
   gltfpack y el taller 3D para los materiales.

El modelo hereda la licencia del diseño (CC BY‑SA 4.0 en el Uno): va en `models/LICENSE-board-model.txt`,
que `board.json` nombra en `model.notice`. Las piezas que la librería no tiene se dibujan aparte
(el USB‑B del Uno, `usb_b.py`).

Sin diseño ni STEP (la Raspberry Pi Zero 2 W), el modelo se hace con las medidas del plano
mecánico: el taller 3D tiene un ejemplo en Blender (`firmlab-modelos/scripts/zero2w.py`).

