# Firmware de prueba del Arduino Uno R3

Los `.hex` de los labs UNO-01…07, de los labs-proyecto OBJ-01…07, de los sistemas SYS-01…12 y de los proyectos de Colegio COL-01…14
(Etapa 24, con las librerías `Servo` y `Keypad` propias de `packs/firmware/arduino-uno-r3/lib`; `packs/firmware/arduino-uno-r3/labs`), compilados con
`make uno-fixtures` (PlatformIO `atmelavr@5.1.0`, núcleo Arduino AVR 5.2.0). La guía los trae para correr los labs sin servidor de compilación (Lite). Los tests de
`src/avr/machine.test.ts` corren este firmware real en avr8js. Si cambia el código de un lab,
vuelve a generarlos. Código propio del curso (MIT).

Cada `.hex` incluye, además del `main.cpp` del lab, el núcleo Arduino AVR compilado (LGPL‑2.1,
fuente en github.com/arduino/ArduinoCore-avr, versión 1.8.6 que trae `framework-arduino-avr`
5.2.0) y avr-libc (BSD). Ver THIRD_PARTY_NOTICES.md.

`GOLD-BLOCKS.hex` (Etapa 16.3) se genera con `make uno-gold`: el sketch
`packs/firmware/arduino-uno-r3/fixtures/GOLD-BLOCKS` con los drivers de `packs/blocks` (bme688,
bmi270, bmm350, fxl6408). Además del núcleo Arduino y avr-libc incluye código adaptado de Nebula
Edge (licencia pendiente de confirmar, THIRD_PARTY_NOTICES.md §5) y el archivo de configuración
del BMI270 de Bosch Sensortec (BSD‑3‑Clause). Si cambia un driver, vuelve a generarlo.

`SLEEP-WDT.hex` (Etapa 18.9) es el sketch `packs/firmware/arduino-uno-r3/fixtures/SLEEP-WDT`: 100 ms
despierto con el MPU‑6050 midiendo, 100 ms en idle y tres power-down despertados por el watchdog.
Es la prueba del sueño de avr8js y del medidor de consumo. Lo genera `make uno-fixtures`, como
`TWI-MPU6050`.
