// STM32duino en la NUCLEO-G474RE: el mismo programa que en el Uno, con los mismos nombres de pin
// (la NUCLEO trae el conector del Uno). La lógica es de 3,3 V.
// Zumbador pasivo en D8: no tiene oscilador, suena a la frecuencia de la onda que le des.
// tone() la genera con el Timer2; noTone() la apaga y deja el pin en bajo.
#include <Arduino.h>

const uint8_t BUZZER_PIN = 8;
const uint16_t SCALE[] = {262, 294, 330, 349, 392, 440, 494, 523};   // do4 a do5, en Hz

void setup() {
  Serial.begin(115200);
  Serial.println(F("zumbador pasivo: una escala"));
}

void loop() {
  for (uint16_t hz : SCALE) {
    tone(BUZZER_PIN, hz);
    Serial.print(F("nota: "));
    Serial.print(hz);
    Serial.println(F(" Hz"));
    delay(400);
  }
  noTone(BUZZER_PIN);
  delay(800);
}
