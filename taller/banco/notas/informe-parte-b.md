# Informe final de la Parte B (banco IM-V2)

Fecha: 2026-12-14. Repositorio del banco: privado (`firmlab-banco`). Rama de FirmLab con los
modelos: `banco-imv2-modelos` (PR para revisión; no se fusiona sin el dueño).

## Banco genérico (2026-12-14)

El banco ya no depende de la IM-V2: todo lo propio de una placa vive en su perfil, `placas/<id>/placa.json`.

- **Perfil:** MCU, consola USB-Serial/JTAG o UART, pines I²C, GPIO reservados, `sdkconfig`, sensores, expansor y SPI opcionales.
- **`herramientas/compilar.py`:** genera los pines y el `sdkconfig` de la placa y compila en `build-<id>`.
- **Firmware:** el de captura busca cada sensor en sus dos direcciones. En el diagnóstico, los extras (expansor, microSD, LoRa, termocupla) se compilan solo si el perfil los declara.
- **Herramientas de Python:** piden `--placa` y comprueban que el firmware sea de esa placa. Toman la placa y el chip del `meta.json` y la escala de la IMU del rango capturado. Exigen el chip explícito.
- **Nombres y descripciones de los modelos:** se generan solos (`textos.py`); lo propio de una placa va en las notas de su perfil.

Verificado:

- En la IM-V2, diagnóstico v2 y captura de 30 s con los tres sensores: 396,7 / 100,5 / 1 Hz, 0 huecos, 0 errores.
- La calibración sale idéntica a la entregada.
- Una placa equivocada se rechaza.
- Los dos firmwares compilan sin advertencias para un ESP32-S3 con consola UART (CS de la microSD por GPIO, sin expansor) y para un ESP32-C3 con USB-Serial/JTAG. Ninguno de los dos se probó en hardware.
- Los 6 modelos, regenerados con el flujo genérico, dan los mismos parámetros. Las reproducciones ahora llenan los 2 MB: BMI270 4 min, BMM350 19 min.

Hallazgo: leer el BMA530 en el arranque del diagnóstico dejó al FXL6408 sin responder (ver `notas/b2-hallazgos.md`), así que salió de esa lista.

## Fidelidad de la simulación (2026-12-14)

FirmLab es de simulación: lo que importa es que un driver se comporte en el simulador como en la placa.

- El comando `tiempos` del diagnóstico mide en el chip real cuánto tarda cada paso, 10 veces cada uno, con dispersión de decenas de µs.
  - Los pasos: reinicio, carga del archivo de configuración, encendido → primer dato, drdy y período, OTP y PMU del BMM350, medición forzada del BME688.
  - Los resultados quedan en `entregas/sensores/<s>/tiempos/chip-a.json`; `herramientas/resumir_tiempos.py` los resume.
- `entregas/fidelidad-simulacion.md` compara esos tiempos con sim-core:
  - la conversión de valores ya es idéntica;
  - los tiempos no: sim-core hace todo al instante, no tiene reloj ni puede hacer NACK.
  - El documento propone qué cambiar en la Parte C.
- Pregunta abierta: el BMI270 da 99,17 Hz por la FIFO (20 min) y 100,15 Hz por drdy (ensayo corto).

## Lo hecho por tarea

| Tarea | Qué se hizo | Cómo se verificó |
|---|---|---|
| B.1 | Repo del banco, imágenes Docker fijadas por digest (`espressif/idf:v5.5.5`, `banco-py:1`, `node:24.14.0-slim`), FirmLab clonado en `vendor/firmlab` (42c3522), puerto confirmado desconectando y conectando (`/dev/ttyACM0`), respaldo completo de la flash original (16 MB, SHA-256 anotado). | El respaldo se leyó entero; los digests están en el README. |
| B.2 | Firmware de diagnóstico: chip, PSRAM, escaneo I²C, identificación de cada sensor, FXL6408, microSD, LoRa (solo lectura), MAX6675, LED, relé (sin carga), BOOT. | Ver `entregas/placas/im-v2/verificacion.json`. |
| B.3 | Firmware de captura (un solo lazo de 1 ms dueño del bus, BMI270 por FIFO, BMM350 por DRDY, BME688 forzado sin bloquear) y `capturar.py`. | Prueba de 30 s con los tres sensores: 100 kHz pierde muestras del BMM350; 400 kHz completa, 0 desbordes, 0 errores de bus. |
| B.4 | Calibración de cada chip en el formato de la plataforma (`calibracion/chip-a.json`). | BME688: sim-core da 0 diferencias en T, P, H y gas en 60 mediciones reales. BMM350: la compensación desde la OTP guardada coincide con la placa hasta 0,0015 µT en 30 149 muestras. |
| B.5 | Tres sesiones de 20 min sin supervisión (s01–s03), los tres sensores a la vez. | Por sesión: BMI270 ~119 000 muestras (99,17 Hz), BMM350 ~30 150 (25,12 Hz), BME688 1200 (1 Hz); 0 desbordes, 0 errores de bus. |
| B.6 | `evaluar_modelo.py` (réplica del motor), `ajustar.py`, `ajustar_reproduccion.py`, seis modelos con `metricas.json` y `validacion.png`. | El evaluador coincide con el motor JS de FirmLab hasta 7·10⁻¹⁷ (64 valores, dos semillas). Cada modelo se valida con una sesión que no se usó para ajustarlo. |
| B.7 | `validar_entrega.py`, capturas a `entregas/`, borrador de la ficha de la placa. | `validar_entrega.py`: 0 errores, 7 avisos (licencia de las capturas y foto de la placa, pendientes del dueño). En FirmLab: la prueba del registro valida los 6 modelos con `validateSensorModel`; las pruebas de sim-core pasan. |

## Modelos

| Modelo | Tipo | Veredicto | Notas |
|---|---|---|---|
| bmi270-quieto-chip-a | ruido-deriva | bueno | razón sd 1,00–1,06; razón Allan 1 s 0,93–1,20 |
| bmi270-quieto-reproduccion-chip-a | reproducción, 4 min | bueno | 2,0 MB |
| bmm350-quieto-chip-a | ruido-deriva | aceptable | mag_y y mag_z: el ruido real está correlacionado más allá de un AR(1) (Allan 1 s 0,73–0,76) |
| bmm350-quieto-reproduccion-chip-a | reproducción, 19 min | pobre | solo por `temp`: su sd depende de la deriva de la pieza |
| bme688-reposo-chip-a | ruido-deriva | pobre | la deriva de la pieza (temperatura, presión del día) no es un paseo aleatorio |
| bme688-reposo-reproduccion-chip-a | reproducción, 20 min | pobre | ídem: entre dos sesiones cambia el ambiente, no el sensor |

El veredicto «pobre» de las reproducciones no dice que la reproducción esté mal: compara dos
sesiones distintas y el ambiente cambió entre ellas. Para el BME688 hace falta un criterio que
separe el ruido del sensor de la deriva del ambiente (o la razón de Allan sola).

## Decisiones

- I²C a 400 kHz (a 100 kHz no alcanza para IMU + magnetómetro).
- Tiempos del BMI270 por ajuste lineal en el número de muestra del FIFO (el sello del USB tiene ±0,5 ms).
- Las líneas que el USB pierde (~0,008 %) quedan como `huecos`: nunca se rellenan.
- `sesgo`: la media solo en el giro (valor verdadero 0); 0 en las demás magnitudes.
- Paseo aleatorio por Allan (A/τ + C·τ, error relativo); ruido y φ del residuo tras una media móvil de 10 s.
- Capturas del BMI270 recortadas a 600 s en la entrega (límite de 20 MB); completas en el banco.
- Licencia CC-BY-4.0 en modelos y calibraciones: **supuesta**, la confirma el dueño.
- Solo modelos de sensor en FirmLab (decisión del dueño); la placa no aparece como placa.

## Lo que no se pudo verificar

microSD, LoRa, MAX6675 (MISO GPIO47 queda en 0), LED RGB, relé, BOOT, Ethernet, RS-485/232,
HX711, ADXL1006, micrófono, batería, entrada de 12–24 V. El eje X del BMM350 marca ≈ −5100 µT
estable. Los escenarios con movimiento o estímulo (encendido-frio, soplido, seis-caras, giros…)
necesitan al dueño presente. Detalle en `entregas/placas/im-v2/FALTANTES.md`.

## Diferencias con el contrato

- BME688 en 0x76 (no 0x77).
- Nombres de columna del BME688 cambiados a los de sim-core (`adc_temp`, `press_hpa`…).
- OTP del BMM350: solo las palabras 0x0D–0x18 son reales; el resto va en 0 (privacidad).
- Flash de 16 MB quad, no 32 MB octal como dice el datasheet.
- Cambios a los bloques bmi270 y bmm350 de FirmLab, en `firmware/bloques/CAMBIOS.md`.
