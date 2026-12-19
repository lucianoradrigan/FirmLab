# Validación de los labs SEN-01…05: placa IM-V2 frente a FirmLab (2026-12-17)

El mismo `example/main.c` de cada bloque de FirmLab (`main` en `6f143a1`), compilado tal cual con
ESP-IDF 5.5.5 para la IM-V2 (solo `board_pins.h` con SDA 42 y SCL 2 del perfil). Va con la capa
`firmware/comun/registro_i2c`, que anota cada transacción I²C. El mismo lab corrió en sim-core
(modo real) con `herramientas/firmlab_registro.mjs` y los dos registros se compararon con
`herramientas/comparar_registros.py`.

Tick de FreeRTOS: 100 Hz, el que simula FirmLab para los labs. Con 1000 Hz, que es el del proyecto
generado, el BMI270 da NACK tras el reinicio: ver `tick1000/`.

| Lab | Secuencia I²C | Esperas (D2: bueno / aceptable / pobre) | Valores frente al modelo medido |
|---|---|---|---|
| SEN-01 escaneo | 111 de 112 alineadas (0,991) | — | 0x18 (BMA530) está en la placa y no en FirmLab |
| SEN-02 BME688 | 117 de 118 (0,992) | 100 / 0 / 2 | 18 de 18 dentro (margen ±2 °C, ±5 hPa, ±10 %HR: otro día) |
| SEN-03 BMI270 | 424 de 424 (1,0) | 206 / 1 / 1 | no concluyente: la placa se movió durante la prueba (giro x/y sd ≈ 0,8 dps) |
| SEN-04 BMM350 | 144 de 144 (1,0) | 40 / 32 / 2 | medias a 1–4 µT del modelo; fuera del rango p0,5–p99,5 de la captura de otro día |
| SEN-05 FXL6408 | 42 de 42 (1,0) | 15 / 0 / 0 | IO0 alterna e IO7 = 1, igual que FirmLab |
| SEN-02 sin esperas | 34 de 34 (1,0) | 9 / 0 / 2 | la primera lectura sale mal en los dos lados, cada uno a su manera |
| SEN-03 sin esperas | 4 de 4 (1,0) | — | falla igual en los dos lados: 2 NACK tras el reinicio y error −1 |

Costo del registro en la placa: 5–11 µs por transacción en promedio (máximo ≈ 320 µs, cuando la
tarea de escritura le quita el núcleo). Se perdieron 0 transacciones.

Las esperas «pobres» son todas esperas de un tick:
- en la placa, `vTaskDelay(1)` dura entre 0 y 10 ms (1,9–2,2 ms en `delay_ms(10)` del BME688 y 8,1 ms en el `delay_ms(14)` del BMM350);
- FirmLab siempre espera el tick entero (10,07–10,29 ms).

## Archivos
- `registros/<lab>/placa.txt`: la consola de la placa (líneas `@I2C,t_fin_us,dur_us,dir,R|W|P,reg,ACK|NACK,n,bytes`).
- `registros/<lab>/firmlab.jsonl` y `firmlab-consola.txt`: lo mismo desde sim-core.
- `registros/<lab>/comparacion.json`: el resultado de `comparar_registros.py`.
- `valores.json`: los valores de la placa frente al rango del modelo medido.
- `tick1000/SEN-03-placa.txt`: el BMI270 con tick de 1 ms (NACK tras el reinicio).
