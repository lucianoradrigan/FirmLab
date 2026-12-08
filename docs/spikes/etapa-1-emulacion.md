# Spike de emulación — Etapa 1 (2026-12-03)

Objetivo (PLAN.md, Etapa 1): comprobar con firmware real qué funciona en QEMU (ESP32‑S3) y en Renode (STM32G474) antes de comprometer el diseño de la Etapa 6, y decidir entre G474 o una placa alternativa para la emulación.

Repetir: `make bootstrap` una vez, luego `make spike-qemu LAB=01-hello`, `make spike-qemu LAB=02-led` y `make spike-renode`. Todo corre **sin red** (`network_mode: none`).

---

## 1. ESP32‑S3 en QEMU de Espressif

**Versión:** `esp-develop-9.2.2-20261109` (binarios oficiales, imagen `infra/docker/emulator-qemu`). Máquina `-machine esp32s3`.
**Firmware:** los mismos binarios que se flashean en la placa (`firmware.factory.bin` de PlatformIO), rellenados a 16 MB (`packs/emulators/qemu-esp32s3/run.sh`).

| Prueba | Resultado |
|---|---|
| Arranque (ROM → bootloader → app, Arduino‑ESP32 3.x / IDF 5.5.5) | ✅ Arranca en ~1,7 s de tiempo emulado |
| UART0 (consola serie) | ✅ Salida completa, con los logs `[I][main.cpp:…]` del firmware |
| Entrada serie (comandos del alumno) | ✅ `help`, `blink 200`, `level 30` y un comando inválido responden igual que en la placa |
| `01-hello`: tarjeta de identidad | ✅ chip, 2 núcleos, flash 16 MB, heap, versión del SDK. ⚠️ MAC = 00:00:… (eFuse vacío) |
| PSRAM octal (módulo N16**R8**) | ❌ No emulada, ni con `-m 8M` (QEMU solo emula PSRAM quad). El firmware lo detecta y sigue sin ella |
| LEDC (`ledcAttach`, `ledcWrite`) | ⚠️ No bloquea ni falla (registros sin efecto), pero **no hay forma de observar el PWM** |
| RMT (`rgbLedWrite`, LED RGB WS2812) | ❌ **Bloquea para siempre.** `01-hello` se cuelga en su `loop()`; `02-led` en `setup()` |
| `02-led` **sin** la llamada a `rgbLedWrite` (variante temporal, fuera del repo) | ✅ Funciona entero: modos, comandos y logs idénticos a la placa |

**Conclusiones para la Etapa 6:**
1. Los labs que solo usan UART, lógica, FreeRTOS y timers corren **tal cual**, con el binario real.
2. El fork `qemu-esp32s3-edu` es más pequeño de lo previsto para los labs de la pista Intro:
   - **RMT mínimo** que complete la transmisión (y reporte el color del WS2812) → desbloquea `01-hello`, `02-led` y cualquier lab que apague el LED RGB.
   - **LEDC observable**: exportar el duty de cada canal por un socket → el LED de la UI sigue el PWM real.
   - **GPIO/IO MUX observables**: mismo canal, para salidas digitales y botones.
3. **PSRAM:** compilar el modo emulado con un entorno PlatformIO que desactive la PSRAM o añadir PSRAM octal al fork. Lo más barato es lo primero, porque ningún lab de Intro la necesita.
4. **MAC/eFuse:** pasar un archivo de eFuse con una MAC de prueba para que la tarjeta de identidad no muestre ceros.

## 2. STM32G474 en Renode

**Versión:** Renode 1.17.1 portable (imagen `infra/docker/emulator-renode`). Renode **no** incluye el G474.
**Plataforma:** `packs/emulators/renode-stm32g474/stm32g474.repl`, compuesta con modelos existentes: `CPU.CortexM` (`cortex-m4f`), `NVIC`, flash 512 KB, SRAM 96 KB, `UART.STM32F7_USART` en USART2, `GPIOPort.STM32_GPIOPort` en GPIOA y `Miscellaneous.LED` en PA5 (LD2 de la Nucleo). RCC como memoria plana.
**Firmware:** `spike/blinky.c`, en C con acceso directo a registros (sin HAL), compilado con `arm-none-eabi-gcc` 12.2 en el build worker.

| Prueba | Resultado |
|---|---|
| Carga del ELF y arranque desde la tabla de vectores | ✅ |
| USART2 (TX) | ✅ Texto completo en el analizador (`G474 spike: hello…`, `tick n`) |
| GPIO PA5 → LED LD2 | ✅ Renode registra cada cambio (`LED state changed to True/False`) |
| Tiempo | ⚠️ Virtual, no exacto al ciclo (el bucle de espera dura 8 ms emulados). Correcto para docencia; los labs de temporización deben usar timers, no bucles |
| HAL de ST (`HAL_Init`, `SystemClock_Config`) | ⏳ No probado: necesita un RCC que responda a las banderas de "ready" (en `stm32g0.repl` hay un ejemplo con `Python.PythonPeripheral`) |

**Decisión sobre G474 vs placa alternativa:** **seguir con el NUCLEO‑G474RE.** La base (núcleo, UART, GPIO, LED) funcionó a la primera reutilizando modelos de Renode. El trabajo pendiente es acotado y se suma al `.repl` por etapas:
1. RCC con banderas de "ready" (Python) → permite `HAL_Init` y la configuración de relojes de CubeMX.
2. EXTI y SysTick/`HAL_Delay` → botón B1 (PC13) y retardos de la HAL.
3. TIM (PWM, ST‑21), ADC (ST‑22/23), DMA, DAC (ST‑24), I²C (ST‑25), LPUART1 (consola real de la Nucleo).
4. FDCAN: no existe modelo en Renode; es el único bloque que probablemente exija escribir uno nuevo.

Si alguno de esos bloques resultara demasiado caro, la alternativa sigue siendo emular una Nucleo F4 (soportada por Renode) para ese lab concreto y usar la G474 en hardware.

## 3. Impacto en el plan
- Etapa 6a puede empezar con labs de UART/FreeRTOS en ESP32‑S3 sin tocar QEMU.
- Etapa 6b (fork de QEMU) se reduce a RMT + LEDC/GPIO observables.
- El `SimAdapter` debe tratar la **entrada serie** como canal de primera clase (ya validado en QEMU) y los **eventos de pin** como flujo separado (Renode ya los emite; en QEMU vendrán del fork).
- El emulador corre **sin red**: los labs Wi‑Fi/BLE siguen en modo conductual, como estaba previsto.
