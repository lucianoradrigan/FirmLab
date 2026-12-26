// MOSFET de nivel lógico en la Arduino Uno R3: GATE D5, con 220 ohm en serie y 10 kohm a GND.
// La carga va entre SU fuente y el drenador; si es una bobina, con su diodo. GND común.
#include <Arduino.h>

const uint8_t GATE = 5;

void setup() {
  pinMode(GATE, OUTPUT);
  digitalWrite(GATE, LOW);               // apagada antes que nada
  Serial.begin(115200);
  Serial.println("mosfet: la carga se prende de a poco");
}

void loop() {
  const int steps[] = {0, 64, 128, 255};
  for (int duty : steps) {
    analogWrite(GATE, duty);
    Serial.print("ciclo: ");
    Serial.print(duty * 100L / 255);
    Serial.println(" %");
    delay(1000);
  }
}
