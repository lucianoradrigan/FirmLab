// Zumbador activo en GPIO7 de la DevKitC-1: un nivel alto lo hace sonar. Un pin de la ESP32-S3
// da poca corriente: si el zumbador pide más de unos 20 mA, manéjalo con un transistor.
#include <Arduino.h>

const int BUZZER_PIN = 7;

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);
  Serial.println("zumbador activo: tres pitidos");
}

void loop() {
  for (int i = 0; i < 3; i++) {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(150);
    digitalWrite(BUZZER_PIN, LOW);
    delay(150);
  }
  Serial.println("pip pip pip");
  delay(1500);
}
