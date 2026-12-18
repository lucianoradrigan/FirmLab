// Zumbador pasivo en GPIO7 de la DevKitC-1: tone() de Arduino-ESP32 usa el LEDC para la onda.
#include <Arduino.h>

const int BUZZER_PIN = 7;
const uint16_t SCALE[] = {262, 294, 330, 349, 392, 440, 494, 523};

void setup() {
  Serial.begin(115200);
  Serial.println("zumbador pasivo: una escala");
}

void loop() {
  for (uint16_t hz : SCALE) {
    tone(BUZZER_PIN, hz);
    Serial.printf("nota: %u Hz\n", hz);
    delay(400);
  }
  noTone(BUZZER_PIN);
  delay(800);
}
