// Sensor de línea TCRT5000 en la Arduino Uno R3: AO A0, DO D2. Mide el blanco al partir: ponlo sobre el piso claro.
#include <Arduino.h>

const uint8_t AO = A0, DO_PIN = 2;

float readVolts() { return analogRead(AO) * 5.0 / 1023; }

float white = 0;

void setup() {
  Serial.begin(115200);
  pinMode(DO_PIN, INPUT);
  white = readVolts();
  Serial.print("linea: blanco en ");
  Serial.print(white, 2);
  Serial.println(" V");
}

void loop() {
  const float volts = readVolts();
  Serial.print(volts, 2);
  Serial.print(volts > white + 1.0 ? " V: linea negra" : " V: piso claro");
  Serial.println(digitalRead(DO_PIN) == HIGH ? " (DO en alto)" : " (DO en bajo)");
  delay(200);
}
