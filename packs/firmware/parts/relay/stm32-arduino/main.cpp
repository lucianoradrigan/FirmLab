// STM32duino en la NUCLEO-G474RE: el mismo programa que en el Uno, con los mismos nombres de pin
// (la NUCLEO trae el conector del Uno). La lógica es de 3,3 V.
// Relé (módulo con transistor y diodo) en D7: el pin solo maneja la entrada del módulo; la bobina
// se alimenta del VCC del módulo. Nunca red eléctrica en los labs: solo cargas de baja tensión.
// Muchos módulos se activan con la entrada en BAJO: cambia RELAY_ON si el tuyo es así.
#include <Arduino.h>

const uint8_t RELAY_PIN = 7;
const uint8_t RELAY_ON = HIGH, RELAY_OFF = LOW;

void setup() {
  Serial.begin(115200);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_OFF);
  Serial.println(F("rele: se cierra 1 s, se abre 1 s"));
}

void loop() {
  digitalWrite(RELAY_PIN, RELAY_ON);
  Serial.println(F("rele: cerrado"));
  delay(1000);
  digitalWrite(RELAY_PIN, RELAY_OFF);
  Serial.println(F("rele: abierto"));
  delay(1000);
}
