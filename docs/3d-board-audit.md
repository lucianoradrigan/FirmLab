# Auditoría de los modelos 3D de las placas

Estado de los cinco modelos que muestran el selector de placas (menú de la barra superior) y
«Conoce la placa» (`BoardExplorer`), y de los puntos que señalan sus componentes. Fecha: 2026‑12‑07.

## 1. Rutas y componentes

| Pieza | Archivo |
|---|---|
| Selector de placa | menú `aria-haspopup="menu"` de la barra superior → `?board=<id>` |
| Explorador | `apps/web/src/features/home/board3d/BoardExplorer.tsx` |
| Escenas | `glb-scene.ts` (GLB), `esp32-scene.ts`, `nucleo-scene.ts` (dibujadas), `generic-scene.ts` (kits sin modelo) |
| Escenario, puntos y líneas | `apps/web/src/ui/stage3d/stage3d.ts` |
| Calibración (solo desarrollo) | `board3d/calibrate/` (`?calibrate`) |
| Registro | `apps/web/src/platform/board-registry.ts` |
| Esquema | `packages/pack-schema/src/{board,kit,constants}.ts` |
| Generadores | `tools/board3d/{rpi,uno,glb}.py`, `pi5_cad.py`, `step2glb.py`, `pi5.sh`, `cad.sh` |

## 2. Causa de los puntos desplazados

1. **Encuadre.** `glb-scene` recentraba el GLB en su caja envolvente y lo reescalaba al ancho de
   la placa. Las piezas que sobresalen (USB, Ethernet, pines) movían el centro, y los puntos, que
   están en mm del marco de la placa, quedaban hasta unos 15 mm fuera (Pi 5). Ahora el modelo declara
   `frame: "board"` y solo se escala (1 unidad = 10 mm).
2. **Registro.** `withFiles` en `board-registry.ts` reconstruía `model3d` solo con `src`, así que
   cualquier otro campo se perdía. Ahora conserva todos los campos.
3. **Oclusión.** Los puntos de la cara inferior (microSD) se veían a través de la placa. Ahora un
   rayo cámara→punto los oculta, junto con sus líneas.
4. **Carreras.** Al cambiar de placa durante una carga, el GLB anterior podía llegar tarde.
   - Ahora la escena comprueba `disposed` antes de colocar el modelo.
   - Los puntos esperan a `ready()`.

## 3. Inventario

### Originales del zip

Ninguno de estos archivos se versiona. Los hashes de los 9 coinciden con `manifest.json`.

| Placa | Original | SHA‑256 | Licencia | Decisión |
|---|---|---|---|---|
| Raspberry Pi 5 | `rpi-5b_with_graphics.step` (dentro de «RP‑010082‑CA‑1 … With Graphics») | `625683b4…478b3e0` (contenedor `1b38b554…`) | MIT, © 2026 Raspberry Pi Ltd | ✅ **Usado**: `board-cad.glb` |
| Raspberry Pi 5 | `raspberry-pi-5.step` | `2919d49b…` | Sin licencia | ❌ |
| Pi Zero 2 W | `.3mf` / `.stl` | `b3a1e48e…` / `43d8368c…` | Sin licencia; malla sin componentes | ❌ Se mantiene el modelo del curso |
| Arduino Uno R3 | `ARDUINO_PCB 3v3.step`, `ARDUINO_PCB_3D.step`, `arduino-model-main.zip` | `fbac6e4f…`, `f2a11a92…`, `d7728e50…` | Terceros, sin licencia | ❌ Se mantiene el modelo del curso |
| NUCLEO‑G474RE | `mb1367_bdp.zip` (Altium MB1367 C y D) | `ca308314…` | ST OPLA (uso con productos ST; no es una licencia libre de redistribución) | 🔗 Solo se consultó: se importó a KiCad 10 (190 huellas) para medir posiciones; no se publica nada derivado |
| ESP32‑S3 | `ESP32-S3_N16R8_DevKitC_GOOUUU-main.zip` | `53c2e261…` | CERN‑OHL‑P / CC BY‑SA (el repositorio no lo deja claro) | ❌ Es un clon GOOUUU con USB‑C, de otra revisión que la DevKitC‑1 v1.0 del curso |

### Modelos que se muestran

| Placa | Modelo | Tipo | SHA‑256 (16) | Tamaño | Marco | Puntos |
|---|---|---|---|---|---|---|
| Arduino Uno R3 | `packs/boards/arduino-uno-r3/models/board.glb` | GLB del curso (`uno.py`) | `658416cedeefe25d` | 91 KB | board | 9 |
| ESP32‑S3 DevKitC‑1 | `esp32-scene.ts` | Dibujado en código | — | — | — | 6 |
| NUCLEO‑G474RE | `nucleo-scene.ts` | Dibujado en código | — | — | — | 5 |
| Raspberry Pi 5 | `models/board-cad.glb` (respaldo: `board.glb`) | CAD del fabricante | `cd34988e2fe4dd95` | 1,7 MB | board | 16 |
| Pi Zero 2 W | `models/board.glb` | GLB del curso (`rpi.py`) | `bb9d743b2867c754` | 142 KB | board | 9 |

## 4. Conversión del CAD de la Pi 5

El proceso es reproducible con `tools/board3d/pi5.sh <carpeta con el STEP>`. Los pasos:

1. `step2glb.py convert` (OpenCascade 7.8, OCP `cadquery-ocp==7.8.1.1.post1`) teselá el STEP con
   0,2 mm de desviación y 0,5 rad. Resultado: GLB en metros, Z arriba, 3489 sólidos.
2. `pi5_cad.py build`:
   - busca el PCB (85 × 56 mm) y lleva todo al marco de la placa;
   - agrupa los sólidos por componente en nodos `part:<id>`, uno por cada componente que tiene llamada;
   - calcula cada ancla en el centro de la cara superior o inferior del componente;
   - escribe un nodo `anchor:<id>` con `extras.lights`, y un informe.
3. gltfpack 1.1.0 con `-cc -kn -ke -km -si 0.35 -se 0.0005`:
   - compresión meshopt y cuantización;
   - simplificación con un error menor que el 0,05 % de cada malla, así la serigrafía sigue legible;
   - de 950 mil a 370 mil triángulos, y de 34 MB a 1,7 MB.
4. `pi5_cad.py stamp` restaura `asset.copyright` y los datos del marco, que gltfpack elimina.
5. `pi5_cad.py install` escribe en `board.json` las anclas del CAD y
   `model3d {src: board-cad.glb, frame: board, fallback: board.glb}`.

El informe completo está en `packs/boards/raspberry-pi-5/models/board-cad.report.json`.

## 5. Validación por punto (Pi 5)

Δ es la distancia entre el ancla calculada sobre el CAD y el punto que estaba dibujado a mano en
`rpi.py`, que se tomó del plano mecánico.

| Parte | Nodo | Δ mm | | Parte | Nodo | Δ mm |
|---|---|---|---|---|---|---|
| bcm2712 | part:bcm2712 | 0,43 | | pi5-mipi | part:cam0 | 1,21 |
| gpio40 | part:header-J8 | 0,07 | | pi5-fan | part:fan | 1,15 |
| pi5-ram | part:ram | 0,61 | | pi5-rtc | part:battery | 0,46 |
| pi5-usb | part:usb-a-lower | 0,27 | | pi5-uart | part:uart | 0,96 |
| pi5-ethernet | part:ethernet | 0,20 | | pi5-button | part:power-button | 0,06 |
| pi5-hdmi | part:hdmi0 | 0,42 | | pi5-leds | part:leds | 0,66 |
| pi5-pcie | part:pcie | 1,94 | | pi5-wireless | part:wireless | 0,43 |
| pi5-microsd | part:microsd (cara inferior) | 1,86 | | pi5-power | part:usb-c | 0,25 |

Pruebas automáticas (`packages/pack-schema/src/models.test.ts`, 95 pruebas):

- cada parte de `board.json` coincide con el nodo `anchor:` del modelo que se muestra (Pi 5, Zero 2 W y el kit del Uno);
- ese nodo enciende componentes que existen;
- el respaldo queda a menos de 3 mm;
- el CAD lleva su licencia y la huella SHA‑256 de origen, y pesa menos de 8 MB.

En el navegador (Playwright con el menú real, a 1440 y 390 px):

- los 16 puntos de la Pi 5 caen sobre sus componentes;
- la microSD se oculta desde arriba;
- los cambios rápidos Arduino→ESP32→NUCLEO→Pi 5→Zero→Arduino, cada 120 ms, terminan en la placa correcta, con un solo lienzo y sin errores de consola;
- se probaron el arrastre, la rueda, el teclado y el cambio de tamaño;
- no hay desplazamiento horizontal a 390 px.

ESP32 y NUCLEO: sus puntos se comprobaron sobre su propio modelo dibujado. No hay GLB.

## 6. Tamaño y rendimiento

| Medida | Pi 5 (CAD) | Zero 2 W (curso) |
|---|---|---|
| Descarga | 1,7 MB (vite dev, local: < 20 ms) | 142 KB |
| Puntos visibles tras entrar en vista | ~130 ms | — |
| FPS con SwiftShader (GL por software, sin GPU) | 4 | 23 |

Solo se midió con GL por software. Con GPU, y sobre todo en móviles reales, está **pendiente de
medir**. Lo que ya abarata el CAD:

- solo el PCB y los componentes con nombre ocultan puntos (capa de oclusión);
- la oclusión se recalcula como mucho cada 150 ms.

## 7. Resumen: placas completas (GLB validado + anclas verificadas)

**3 de 5**:

- Raspberry Pi 5: CAD oficial con licencia MIT.
- Pi Zero 2 W: GLB del curso.
- Arduino Uno R3: GLB del curso.

ESP32‑S3 y NUCLEO‑G474RE se muestran con modelos dibujados en código. Sus puntos son correctos sobre
ese dibujo, pero no tienen un GLB validado.

## 8. Pendientes

- **NUCLEO.**
  - El dibujo no sigue la disposición real. Según el layout de ST (MB1367 D):
    - B1/B2 a −12 mm del centro, hacia el USB;
    - LD2 a −11 mm;
    - el MCU a +17 mm.
  - En el dibujo los botones están a −20 mm y el MCU a +9 mm.
  - Hay que mover el dibujo a esas medidas, que son datos y no material redistribuido, o pedir a ST
    permiso para publicar el modelo.
- **ESP32‑S3.** Buscar un modelo de la DevKitC‑1 v1.0 con licencia clara, o redibujar con el plano de Espressif.
- **Arduino Uno y Zero 2 W.** Solo los STEP/3MF de terceros son mejores, y no tienen licencia. Hace
  falta un modelo con licencia, o el permiso del autor.
- **Rendimiento.** Medir con GPU y en un móvil. Si hace falta, bajar más la simplificación del CAD:
  `-si` en `pi5.sh`.
