# Librerías del Uno (Etapa 24 y Línea T)

Cuatro librerías chicas, escritas para FirmLab, con la misma forma de uso que las de Arduino, para que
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
- `Stepper`: `Stepper(pasos, p1, p2, p3, p4)` (y con dos pines), `setSpeed` y `step`, que espera a
  que terminen los pasos. Dos bobinas a la vez. Con la plaquita ULN2003 y el 28BYJ-48 los pines van
  en el orden IN1, IN3, IN2, IN4, y una vuelta son 2048 pasos.
- `Adafruit_NeoPixel`: lo que usan los proyectos (`begin`, `show`, `setPixelColor`, `fill`, `clear`,
  `setBrightness`, `Color`, `ColorHSV`, `numPixels`), para tiras WS2812B. Escrita para FirmLab: no
  trae código de Adafruit. `ColorHSV` reparte los tonos en 1536 pasos, como la original, sin su
  corrección gamma.

En un Uno de verdad, con el IDE de Arduino, el mismo código compila con las librerías oficiales
(Servo y Stepper vienen con el IDE; Keypad y Adafruit NeoPixel se instalan desde el gestor de
librerías).
