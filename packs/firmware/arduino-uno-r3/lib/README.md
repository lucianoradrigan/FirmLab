# Librerías del Uno (Etapa 24)

Dos librerías chicas, escritas para FirmLab, con la misma forma de uso que las de Arduino, para que
el código de los proyectos de Colegio sea el de siempre (`#include <Servo.h>`, `#include <Keypad.h>`)
y se compile sin Internet (el núcleo AVR de PlatformIO no las trae).

- `Servo`: `attach`, `write`, `writeMicroseconds`, `read`, `attached`, `detach`. Usa el Timer1 del
  ATmega328P, así que **solo funciona en D9 y D10** (la de Arduino usa una interrupción y sirve en
  cualquier pin). Por defecto 0° = 1000 µs y 180° = 2000 µs, las cifras del servo SG90 que simula
  FirmLab; la de Arduino usa 544–2400 µs (un giro un poco más amplio). `attach(pin, min, max)`
  cambia los límites. Mientras hay un servo, `analogWrite` en D9 y D10 no funciona.
- `Keypad`: `Keypad(makeKeymap(teclas), filas, columnas, nFilas, nColumnas)` y `getKey()`, que
  devuelve la tecla recién apretada o `NO_KEY`. Pone las filas como salidas y lee las columnas con
  pull-up, con antirrebote de 20 ms.

En un Uno de verdad, con el IDE de Arduino, el mismo código compila con las librerías oficiales
(Servo viene con el IDE; Keypad se instala desde el gestor de librerías).
