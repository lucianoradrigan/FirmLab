// ESPA-01: el blink de UNO-01, en Arduino-ESP32. El LED de la placa se prende y se apaga cada
// medio segundo, y el monitor serie (115200) lo cuenta.
//
// Lo que cambia frente al Uno: la ESP32-S3 trabaja a 3,3 V y su "LED de la placa" no es uno solo.
//   - DevKitC-1: un RGB direccionable (WS2812) en GPIO48. No se prende con digitalWrite: lleva
//     un tren de pulsos con el color, que rgbLedWrite() arma con el periférico RMT.
//   - IM-V2: tres LED (R, G, B) en GPIO4/5/6, activos en bajo: LOW prende, HIGH apaga.
#include <Arduino.h>
#include "board_pins.h"

const unsigned long HALF_PERIOD_MS = 500;

static void led(bool on) {
#if defined(BOARD_RGB_PIN)
  // Brillo 32 de 255: el WS2812 a pleno encandila.
  rgbLedWrite(BOARD_RGB_PIN, 0, on ? 32 : 0, 0);  // verde
#else
  digitalWrite(BOARD_LED_G, on ? BOARD_LED_ON : BOARD_LED_OFF);
#endif
}

void setup() {
  Serial.begin(115200);
#if !defined(BOARD_RGB_PIN)
  for (int pin : {BOARD_LED_R, BOARD_LED_G, BOARD_LED_B}) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, BOARD_LED_OFF);
  }
#endif
  Serial.printf("ESPA-01 blink en %s\n", BOARD_NAME);
}

void loop() {
  led(true);
  Serial.println("LED on");
  delay(HALF_PERIOD_MS);
  led(false);
  Serial.println("LED off");
  delay(HALF_PERIOD_MS);
}
