# Spike Etapa 11.2: QEMU `arduino-uno` frente a avr8js

**Pregunta:** ¿el Arduino Uno se emula mejor con la máquina `arduino-uno` de QEMU upstream (en el
servidor, como la ESP32 y la STM32) o con avr8js (en el navegador)?

**Respuesta:** avr8js. Con el mismo firmware, QEMU no avanza el tiempo de Arduino: los labs se quedan
en su primera línea.

## Cómo se probó (2026-12-06)

- QEMU 10.0.13 de Debian trixie (`qemu-system-misc`), en un contenedor desechable; no queda en
  ninguna imagen del proyecto.
- Los cinco `.hex` de los labs UNO-01…05 (los mismos de `packages/sim-core/fixtures/uno`), pasados a
  binario y cargados con `qemu-system-avr -machine arduino-uno -bios <lab>.bin -nographic -serial
  stdio`, 5 s cada uno, con `on` y `status` por la serie y `-d unimp,guest_errors`.
- avr8js 0.21.1, con los tests de `packages/sim-core/src/avr/machine.test.ts` sobre los mismos `.hex`.

## Resultado

| Lab | QEMU `arduino-uno` | avr8js |
|---|---|---|
| UNO-01 parpadeo | imprime el título y «LED on», y se queda ahí: `delay()` nunca termina | parpadea a 1 Hz |
| UNO-02 comandos | responde `on`; `status` dice «uptime 0 s» | responde y cuenta el tiempo |
| UNO-03 PWM en D9 | «duty 0 %» y nada más; «pwm modes are unsupported» | 490 Hz con el duty del fade |
| UNO-04 botón en D2 | no puede leer el puerto D (`atmega-gpio-d: unimplemented device read`) | lee el botón |
| UNO-05 ADC en A0 | `A0 = 0` siempre (`avr-adc: unimplemented`) | lee el voltaje del deslizador |

La causa común: el **Timer0** de 8 bits no está implementado (más de un millón de lecturas sin
modelo en 5 s), y el núcleo de Arduino mide `millis()` y `delay()` con él. Tampoco hay ADC, ni
lectura de los puertos, ni PWM. Solo la USART y la CPU funcionan.

## Consecuencias

- El Uno se emula con avr8js en un Web Worker (decisión 14 de `PLAN.md`): el servidor solo compila y
  la emulación no consume CPU del servidor por alumno.
- Si algún día hiciera falta el Uno en el servidor (por ejemplo, para corregir automáticamente),
  avr8js corre también en Node; QEMU no sirve para estos labs sin escribir el Timer0, el ADC y el
  GPIO.
