# Firmware de prueba del Arduino Uno R3

Los `.hex` de los labs UNO-01…05 (`packs/firmware/arduino-uno-r3/labs`), compilados con
`make uno-fixtures` (PlatformIO `atmelavr@5.1.0`, núcleo Arduino AVR 5.2.0). Los tests de
`src/avr/machine.test.ts` corren este firmware real en avr8js. Si cambia el código de un lab,
vuelve a generarlos. Código propio del curso (MIT).

Cada `.hex` incluye, además del `main.cpp` del lab, el núcleo Arduino AVR compilado (LGPL‑2.1,
fuente en github.com/arduino/ArduinoCore-avr, versión 1.8.6 que trae `framework-arduino-avr`
5.2.0) y avr-libc (BSD). Ver THIRD_PARTY_NOTICES.md.
