// Relé (módulo con transistor y diodo) en GPIO16 de la DevKitC-1. Un módulo de 5 V puede no
// conmutar con 3,3 V en su entrada: elige uno de 3,3 V o revisa su umbral. Nunca red eléctrica.
#include <Arduino.h>

const int RELAY_PIN = 16;
const int RELAY_ON = HIGH, RELAY_OFF = LOW;   // muchos módulos se activan en BAJO

void setup() {
  Serial.begin(115200);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_OFF);
  Serial.println("rele: se cierra 1 s, se abre 1 s");
}

void loop() {
  digitalWrite(RELAY_PIN, RELAY_ON);
  Serial.println("rele: cerrado");
  delay(1000);
  digitalWrite(RELAY_PIN, RELAY_OFF);
  Serial.println("rele: abierto");
  delay(1000);
}
