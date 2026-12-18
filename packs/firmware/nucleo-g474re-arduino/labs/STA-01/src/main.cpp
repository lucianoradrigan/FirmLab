// STA-01: el blink de UNO-01 en la NUCLEO-G474RE con STM32duino. LD2 (verde) está en PA5, que en
// el conector Arduino de la placa es D13, el mismo número que el LED L del Uno.
//
// Lo que cambia frente al Uno: la STM32G474 trabaja a 3,3 V (casi todos sus pines toleran 5 V
// como entrada digital, "FT" en la hoja de datos, pero no como entrada analógica) y corre a
// 170 MHz. El código no cambia: es la gracia de un core Arduino.
#include <Arduino.h>

const unsigned long HALF_PERIOD_MS = 500;

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);  // LED_GREEN = PA5 en la variante NUCLEO_G474RE del core
  Serial.begin(115200);          // USART2 por el VCP del ST-LINK
  Serial.println("STA-01 blink: LD2 en PA5");
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println("LED on");
  delay(HALF_PERIOD_MS);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("LED off");
  delay(HALF_PERIOD_MS);
}
