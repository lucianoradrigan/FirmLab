# IM-V2: lo que falta para el kit de placa

Borrador del 2026-12-14. Lo verificado en la placa está en `verificacion.json`. **No se publica**:
el dueño decidió que por ahora solo los modelos de sensor van a FirmLab.

## Lo tiene que dar el dueño (o InertialMetrics)
- **Permiso de publicación** de la ficha, la foto y el pinout (pregunta 6 del extracto del datasheet).
- **Nombre** en FirmLab (IM-V2 o IM-Asset), **fabricante**, **revisión**, **autores** (solo nombres) y **licencia** de los archivos.
- **Esquemático** o archivos del diseño (KiCad / PDF / STEP). Sin ellos no hay medidas, conectores ni pinout de los JST.
- **Fotos** de arriba y de abajo de al menos 1200 px (la del datasheet mide 1068 px).
- **Etiqueta del módulo** ESP32-S3: lo medido (flash quad de 16 MB, PSRAM octal de 8 MB) no calza con el WROOM-2 N32R8V del datasheet ni con la flash octal de la placa de Nebula.
- **Botón PWR**: qué hace; puede que algunos periféricos se alimenten de un riel que maneja él.

## Por confirmar en la placa (con el esquemático)
- **SPI (MISO GPIO47 en 0)**: la microSD, el LoRa y la termocupla no responden. Hipótesis: el DOUT del HX711 sobre MISO, periféricos sin alimentación o MISO en otro pin.
- **LED RGB** (datasheet: GPIO4/5/6) y **relé** (GPIO8): sin respuesta visible ni audible.
- **Botón BOOT** (GPIO0): repetir la prueba.
- **BMM350, eje X ≈ −5100 µT** estable: falta la prueba de giro para saber si es un campo cercano (imán, acero) o el sensor.
- Ethernet, RS-485/RS-232, HX711, ADXL1006, micrófono, batería y la entrada de 12–24 V: sin probar.

## Para la Parte C
- `onboard[]` usa `"peripheral": "USB_SERIAL_JTAG"`: revisar que exista con ese nombre en `packs/mcus/esp32s3`.
- Los sensores del bus I²C están verificados (dirección e identificación) y se pueden declarar ya.
