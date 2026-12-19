# Cambios a los bloques de FirmLab (base: vendor/firmlab en 42c3522)

Copias locales que usa `firmware/captura`. Cada cambio lleva la marca `[banco]` en el código.
Son para que la Parte C los lleve a FirmLab; aquí no se modifica FirmLab.

## bmi270
1. **Espera tras el reinicio por software.** El bloque espera 2 ms (lo que pide la hoja de datos),
   pero en la IM-V2 el chip no hace ACK hasta 2–4 ms después (medido con el diagnóstico: error de bus a
   1 y 2 ms, bien desde 4 ms). Con 2 ms, `bmi270_init` falla de forma intermitente con `SENSOR_ERR_BUS`.
   Cambio: tras los 2 ms, reintentar la lectura de `CHIP_ID` cada 1 ms hasta 20 ms en total.
2. **`bmi270_read` exige también `drdy_gyr`.** Antes solo miraba `drdy_acc`. Justo después de iniciar, el
   acelerómetro ya tiene datos y el giro todavía no arranca, así que la primera lectura devolvía el giro
   en 0,0,0. Cambio: `SENSOR_ERR_NOT_READY` hasta que estén los dos.

## bmm350
1. **`bmm350_read` partido en `bmm350_read_raw` + `bmm350_compensate`**, sin cambiar las cuentas, para
   entregar los registros crudos (24 bits con signo) junto a los valores compensados, como pide el contrato.
2. **`otp[32]` en `bmm350_t`**: las palabras de la OTP tal como se leyeron, para `calibracion/chip-a.json` (B.4).

## bme688
Sin copia: `firmware/captura` usa `bme688_init` y las funciones públicas de compensación del bloque, y hace
la medición forzada sin bloquear (disparo, sondeo de `new_data_0` y lectura de 0x1F..0x2D con el mismo
desarmado del bloque). Observación para C: la primera medición tras `bme688_init` sale con `heat_stab=0`.
