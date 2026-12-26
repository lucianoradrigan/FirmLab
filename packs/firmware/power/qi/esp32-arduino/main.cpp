// Carga por Qi: /CHG del BQ51013B en GPIO4 (bajo: recibe energía) y STAT del MCP73831 en GPIO5.
#include <Arduino.h>

const uint8_t QI_ON = 4, STAT = 5;

void setup() {
  Serial.begin(115200);
  pinMode(QI_ON, INPUT_PULLUP);
  pinMode(STAT, INPUT);
}

void loop() {
  static bool was = false;
  static unsigned long since = 0, last = 0;
  static int losses = 0;
  const bool on = digitalRead(QI_ON) == LOW;
  if (on != was) {
    delay(200);                             // al apoyarlo, la bobina se conecta y se corta
    if ((digitalRead(QI_ON) == LOW) == on) {
      was = on;
      if (on) since = millis();
      else losses++;
      Serial.println(on ? "qi: recibe energia" : "qi: sin energia");
    }
  }
  if (on && millis() - last > 5000) {
    last = millis();
    Serial.printf("qi: %lu s, %s\n", (millis() - since) / 1000, digitalRead(STAT) == LOW ? "cargando" : "carga completa");
    // Se corta muchas veces: está corrido, hay un metal en medio o se calienta.
    if (losses >= 3) Serial.println("qi: revisa la posicion y que no haya metal");
  }
}
