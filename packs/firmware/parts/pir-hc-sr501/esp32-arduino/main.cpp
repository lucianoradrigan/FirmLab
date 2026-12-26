// Sensor PIR en la ESP32-S3-DevKitC-1: OUT GPIO4. Avisa cada vez que empieza y termina un movimiento.
#include <Arduino.h>

const uint8_t OUT = 4;

void setup() {
  Serial.begin(115200);
  pinMode(OUT, INPUT);
  Serial.println("pir: listo (al encenderlo, dale un minuto)");
}

void loop() {
  static bool was = false;
  static unsigned long since = 0;
  const bool motion = digitalRead(OUT) == HIGH;
  if (motion != was) {
    was = motion;
    if (motion) {
      since = millis();
      Serial.println("movimiento");
    } else {
      Serial.print("quieto, tras ");
      Serial.print((millis() - since) / 1000.0, 1);
      Serial.println(" s");
    }
  }
  delay(20);
}
