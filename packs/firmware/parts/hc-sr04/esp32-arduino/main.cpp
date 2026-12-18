// HC-SR04 en la DevKitC-1: TRIG en GPIO5, ECHO en GPIO6 con un divisor (1 kΩ arriba, 2 kΩ abajo):
// el ECHO es un pulso de 5 V y la ESP32-S3 no tolera más de 3,3 V. pulseIn() mide el alto.
#include <Arduino.h>

const int TRIG = 5, ECHO = 6;

long readCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  const unsigned long us = pulseIn(ECHO, HIGH, 30000UL);
  return us == 0 ? -1 : (long)((us + 29) / 58);
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.println("distancia por ultrasonido");
}

void loop() {
  const long cm = readCm();
  if (cm < 0) Serial.println("distancia: sin eco");
  else Serial.printf("distancia: %ld cm\n", cm);
  delay(200);
}
