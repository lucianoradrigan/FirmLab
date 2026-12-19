# Qué cambia en FirmLab en la Fase 2

Esto es lo que habría que hacer en FirmLab para usar las entregas de la Fase 1. En la Fase 1 no se
tocó FirmLab: todo se probó en el clon `vendor/firmlab` (`ee8521f`) y quedó sin commit.

## 0. Antes que nada: el arreglo de velocidad de la IM‑V2

`main` no tiene `8bd1b73` ni `e64fd66` (rama etapa-18): sin ellos, girar la IM‑V2 se traba, con el
modelo de hoy y con el nuevo. Medido en el clon con el modelo nuevo, 2 s de arrastre en Chromium:
3,77 s de JS del hilo principal sin el arreglo, 0,01 s con él. Los modelos nuevos conservan los
nombres, así que el arreglo funciona igual (`glb-scene.test.ts`: 9 de 9).

## 1. Archivos que se copian

| Placa | De | A |
|---|---|---|
| IM‑V2 | `entregas/im-v2/board.glb` | `packs/boards/im-v2/models/board.glb` (el archivo que nombra `kit.json` → `model.file`) |
| Arduino Uno R3 | `entregas/arduino-uno-r3/board.glb` | `packs/boards/arduino-uno-r3/models/board.glb` |
| Raspberry Pi Zero 2 W | `entregas/raspberry-pi-zero-2w/board.glb` | `packs/boards/raspberry-pi-zero-2w/models/board.glb` |
| Raspberry Pi 5 | `entregas/raspberry-pi-5/board.glb` | `packs/boards/raspberry-pi-5/models/board-cad.glb` (el respaldo `board.glb` no cambia; `LICENSE-board-cad.txt` sigue al lado) |
| ESP32‑S3 DevKitC‑1 | `entregas/esp32-s3-devkitc1/board.glb` | `packs/boards/esp32-s3-devkitc1/models/board.glb` (nuevo) |
| NUCLEO‑G474RE | `entregas/nucleo-g474re/board.glb` | `packs/boards/nucleo-g474re/models/board.glb` (nuevo) |

`scripts/clon-modelos.sh nuevos` hace exactamente esto en el clon; sirve de receta.

## 2. ESP32‑S3 y NUCLEO: de dibujo en código a archivo

- `board.json`: `model3d` pasa de `{"procedural": "esp32-devkitc"}` / `{"procedural": "nucleo-64"}`
  a `{"src": "models/board.glb", "frame": "board"}`. El esquema (`packages/pack-schema/src/board.ts`)
  ya acepta esa forma; no hace falta tocarlo.
- Anclas: el GLB trae un nodo `anchor:<id>` por pieza, en mm y en el marco `board`, con las mismas
  coordenadas que hoy tiene `anchors` en `board.json`, y `extras.lights = ["part:<id>"]`. Si
  `board.json` sigue declarando `anchors`, deben coincidir (hoy coinciden: salen de ahí).
- Las piezas son grupos `part:<id>` con los mismos id que `ESP32_PARTS` / `NUCLEO_PARTS`; el
  resaltado y las tarjetas funcionaron en el clon sin cambios (capturas del después, 0 errores de
  consola).
- Las escenas en código (`esp32-scene.ts`, `nucleo-scene.ts`) **no se borran**: la página del chip
  (`features/chip/scenes/descent-scene.ts`) las usa para el descenso al chip. Solo dejan de ser el
  modelo de la sección Placas.
- Se pierde, en la sección Placas de estas dos placas, lo que el dibujo hacía con código: los
  contornos de tinta, las ondas de la antena y que el color del PCB siga el tema (el GLB se
  exportó con el tema claro). A decidir en la revisión: si importa, estas dos placas se quedan
  dibujadas y se aplica solo el material (barniz, metales) dentro de la escena.

## 3. Pruebas que pueden cambiar

- `packages/pack-schema/src/models.test.ts`: los tamaños (< 5 MB Zero, < 8 MB Pi 5) se cumplen.
  La Pi 5 conserva `asset.copyright` («Raspberry Pi Ltd, MIT»), `extras.sourceSha256` y
  `LICENSE-board-cad.txt`. Los nodos `holecentre:*`, `pin1:J8` y `pin:J8:*`/`pad:J8:*` están, en las
  mismas posiciones (validación: 0,0000 mm).
- `apps/web/src/features/home/board3d/calibrate/`: los archivos de calibración guardan
  `modelSha256`. Un archivo de calibración hecho con el modelo de hoy avisará «hecho con otra versión
  del modelo» al importarlo; hay que regenerarlo o aceptar el aviso.
- `apps/web/src/features/home/board3d/nucleo-anchors.test.ts` y las pruebas de `glb-scene` /
  `models.ts` que esperan `procedural` para ESP32 y NUCLEO, si se pasa a archivo.
- `tools/board3d/step_board.py stamp` y `tools/board3d/pi5_cad.py stamp`: si se vuelve a generar un
  modelo desde el STEP, sale el modelo viejo. El paso nuevo es `firmlab-modelos/scripts/placa.sh
  <id>` después del sello.

## 4. Imágenes de la portada

`apps/web/src/assets/board-renders/<id>.webp` salen del visor (`tools/board3d/renders.sh`).
Hay que regenerarlas las seis después de copiar los modelos (y después de la luz nueva, si se
aprueba la R.7).

## 5. La luz (R.7)

`entregas/visor-iluminacion.patch`, contra `main` (`ee8521f`), toca dos archivos:
`ui/stage3d/stage3d.ts` (un método `studioLight()`: ambiente RoomEnvironment por PMREM, sin
archivos de imagen, y tone mapping neutro) y `features/home/board3d/glb-scene.ts` (lo llama
después de cargar un modelo de archivo). Las escenas dibujadas no lo llaman. Pasa `tsc` y `eslint`
en el clon. No incluye el gancho de capturas (`scripts/clon-captura.patch`), que es solo del taller.
