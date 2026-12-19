# Código generado por FirmLab en la IM-V2 (2026-12-17)

Proyecto «IM-V2 sensores»: IM-V2 con BME688 (0x76), BMI270 (0x68) y BMM350 (0x14) en SDA 42 y
SCL 2. Lo generó `generateProject` de FirmLab (`main` en `6f143a1`) desde Node, con vitest, sin
tocar el repositorio (`generar.test.ts` y `generar.vitest.config.ts`). Salieron 22 archivos y
ninguna nota de «Falta».

- **Compila tal cual** con ESP-IDF 5.5.5: 0 advertencias (`compilacion.txt`).
- **En la placa** (`generado-tal-cual.txt`):
  - La consola sale por USB (también va a USB-Serial/JTAG).
  - BME688 y BMM350 leen bien: 25,3 °C, 1000,7 hPa, 60,5 %HR; B = (−5101, 259, 10) µT, como el banco.
  - **El BMI270 no arranca**: «bmi270: no responde».
- **Por qué** (`generado-registro.txt`, el mismo código con el registro I²C): el proyecto usa tick de 1000 Hz. `delay_ms(2)` tras el reinicio dura 1–2 ms y el chip necesita ≈ 1,8 ms (NACK en 0x7C).
- **Frente a la simulación:** FirmLab simula los labs con tick de 100 Hz y espera siempre el tick entero, así que el BMI270 arranca en el simulador y no en la placa con el proyecto generado.
- **Wi-Fi/MQTT:** no se probó. El dueño no dejó el archivo de la red.
