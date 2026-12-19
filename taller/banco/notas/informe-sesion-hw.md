# Informe: sesión con la placa IM-V2 (H.0–H.6), 2026-12-17

FirmLab `main` en `6f143a1` (worktree de solo lectura); placa chip-a. El dueño estuvo presente
para la H.0–H.4. La H.5, las capturas de movimiento, queda para un estudiante con el kit de
`entregas/kit-capturas-imv2/`.

## Labs: la placa frente a FirmLab (H.1–H.2)

Mismo `example/main.c`, solo con los pines del perfil, y la capa `firmware/comun/registro_i2c`.
Detalle en `entregas/validacion-labs/`.

| Lab | Secuencia I²C | Esperas D2 (b / a / p) | Valores | Veredicto |
|---|---|---|---|---|
| SEN-01 | 111/112 | — | el BMA530 (0x18) solo está en la placa | bien; falta el 0x18 en FirmLab |
| SEN-02 | 117/118 | 100 / 0 / 2 | dentro del modelo (con margen de otro día) | bien |
| SEN-03 | 424/424 | 206 / 1 / 1 | no concluyente (la placa se movió) | bien en secuencia; repetir valores en reposo |
| SEN-04 | 144/144 | 40 / 32 / 2 | 1–4 µT del modelo | bien; el FGR se pierde (ver abajo) |
| SEN-05 | 42/42 | 15 / 0 / 0 | igual | bien |
| SEN-02 sin esperas | 34/34 | 9 / 0 / 2 | primera lectura mala en los dos lados | falla igual |
| SEN-03 sin esperas | 4/4 | — | 2 NACK y error −1 en los dos lados | falla igual |

- Costo del registro: 5–11 µs por transacción; 0 pérdidas.
- Todas las esperas «pobres» son de un tick: en la placa duran 0–10 ms y en FirmLab siempre 10,07–10,29 ms.

## Código generado (H.3)

Proyecto IM-V2 + BME688 + BMI270 + BMM350 (`entregas/validacion-codigo-generado/`):
- Compila tal cual, con 0 advertencias.
- En la placa, BME688 y BMM350 leen bien.
- **El BMI270 no arranca**: con el tick de 1000 Hz del proyecto, `delay_ms(2)` dura 1–2 ms y el chip necesita ≈ 1,8 ms (NACK).
- MQTT no se probó: no hubo archivo de red.

## Hardware (H.4)

| Punto | Resultado |
|---|---|
| H.0 chip, flash y PSRAM | iguales a `verificacion.json` |
| LED RGB | **no enciende** con ningún firmware ni nivel; el código del dueño es correcto |
| Relé | **funciona** (FXL6408 salida 1) |
| VBAT (GPIO3) | ≈ 4,24 V |
| MISO | sigue en 0; todos los CS en alto; falta multímetro |
| FXL6408 «colgado» | **límite de 8 dispositivos de firmlab-i2c**, no hardware |
| BMM350 con el PMU ocupado | el comando se pierde |
| BMI270, tasa | FIFO 99,174 Hz; dato listo 100,14 Hz (misma sesión) |
| BMI270, carga de configuración | 228,9 ms en la placa frente a 201,3 ms en FirmLab |

## Modelos nuevos (H.5)

Ninguno en esta sesión. El dueño delegó las capturas en un estudiante que solo tiene un navegador.
`entregas/kit-capturas-imv2/` trae:
- `captura.html`: Web Serial, 13 escenarios guiados con cuenta regresiva, revisión al terminar y archivo `.txt`;
- el firmware de captura listo para esptool-js;
- `GUIA.md` y `notas.md`.

La página y el importador se probaron con la placa, 20 s por sensor, sin problemas. Cuando lleguen
los archivos: `herramientas/importar_captura_web.py <archivos>`, después `ajustar.py` y
`ajustar_reproduccion.py`.

## Tareas de corrección para FirmLab (Etapas 21/22)

| # | Archivo | Cambio | Evidencia |
|---|---|---|---|
| 1 | `packs/blocks/firmlab-i2c/firmlab_i2c.c` (`bus_delay`) | Esperar al menos `ms`: `pdMS_TO_TICKS(ms) + 1` ticks (o redondear hacia arriba más un tick) | BMI270 con NACK en el proyecto generado (tick 1000); FGR del BMM350 perdido en SEN-04 (8,1 ms) |
| 2 | `packs/blocks/firmlab-i2c/firmlab_i2c.c` (`device_for`) | No guardar el handle de una dirección que no respondió (o liberarlo), y devolver un error propio con la tabla llena | `bmamask 63`: «más de 8 dispositivos» tras leer 10 direcciones |
| 3 | `tools/wasm/compat/firmlab_wasm.c` (+ reloj de sim-core) | `vTaskDelay(n)` real dura entre n−1 y n ticks según la fase; hoy siempre dura n ticks y un poco más | esperas de 1 tick: 1,9–8,1 ms en la placa, 10,07–10,29 ms en FirmLab |
| 4 | `packages/sim-core` (bus I²C, modo real) | Sumar el costo de software del driver de ESP-IDF por transacción. **Corregido en la Etapa 21:** ≈ 108 µs, no 200. Los 202 µs (máximo 257) son el hueco entre dos escrituras a INIT_DATA, que incluye la escritura a INIT_ADDR; (228,9 − 201,3) ms / 256 transacciones ≈ 108 µs | BMI270, carga de configuración: 228,9 ms frente a 201,3 ms |
| 5 | `packs/blocks/bmm350/bmm350.c` (`bmm350_init`) | Tras BR, FGR y UPD_OAE, sondear PMU_CMD_STATUS_0 bit 0 en vez de esperas fijas | un comando con el PMU ocupado se pierde (`bmmpmu`) |
| 6 | `packages/sim-core`, modelo del BMI270 | Tasa propia para la FIFO (99,17 Hz) y para el dato listo (100,14 Hz) | misma sesión, 120 s de FIFO y 10 repeticiones de dato listo |
| 7 | sim-core, `WASM_SENSOR_BOARD` / kit IM-V2 | Agregar el BMA530 en 0x18 (al menos el ID 0xC2) | SEN-01: 0x18 responde en la placa |
| 8 | `apps/web/src/domain/codegen/` + `packs/boards/im-v2/board.json` (`onboard`) | Que el generador ofrezca el LED RGB integrado: LEDC, activo en bajo, como el componente `imv2_led` del dueño | `firmware/ejemplos/imv2-led/` compila y corre; en el kit ya está `active: low` |

## Decisiones

- Decidí compilar los labs con tick de 100 Hz, el que simula FirmLab. Con 1000 Hz el BMI270 no arrancaba (`--tick 1000` lo reproduce). Para cambiarlo: `firmware/labs/sdkconfig.defaults`.
- Decidí guardar el componente `imv2_led` del dueño sin cambios en `firmware/ejemplos/imv2-led/`, como referencia para la tarea 8.
- Decidí hacer el kit del estudiante con Web Serial y no con Python: el estudiante no tiene terminal ni asistentes de código. Para cambiarlo: `capturar.py` sigue igual y comparte `escribir()` con el importador.
- Decidí que los comandos nuevos del diagnóstico (`exp`, `adc`, `fxlregs`, `bmmpmu`, `bmarepro`, `bmamask`, `rdseq`) tomen los pines y salidas del perfil, o del comando, y que solo lean, salvo `exp` (solo las salidas que el perfil nombra) y `bmmpmu` (deja el BMM350 suspendido).
- Decidí no tocar el MISO más allá de leerlo: no se escribió en la microSD ni se transmitió por LoRa.

## Pendiente con la placa

- Las capturas de la H.5: las hace el estudiante con el kit.
- LED1 y MISO: medir con multímetro (ánodo de LED1 y resistencia de MISO a GND, sin alimentar).
- La revisión de la placa (serigrafía) y si hay una LiPo conectada.
- MQTT por Wi-Fi: necesita el archivo de red del dueño.
- SEN-03: repetir los valores con la placa en reposo.
- La placa quedó con el firmware de captura (`firmware/captura`, el mismo del kit).
