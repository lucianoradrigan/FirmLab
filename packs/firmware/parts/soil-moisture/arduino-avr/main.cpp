// Sensor capacitivo de humedad de suelo en la Arduino Uno R3: OUT A0.
#include <Arduino.h>

const uint8_t OUT = A0;
const float DRY = 2.54, WATER = 1.27;          // volts en el aire y en un vaso de agua: mide los tuyos

void setup() {
  Serial.begin(115200);
  Serial.println("suelo: listo");
}

void loop() {
  float volts = 0;
  for (uint8_t i = 0; i < 16; i++) volts += analogRead(OUT) * 5.0 / 1023;
  volts /= 16;
  const int percent = constrain((int)lround(100 * (DRY - volts) / (DRY - WATER)), 0, 100);
  Serial.print(volts, 2);
  Serial.print(" V humedad: ");
  Serial.print(percent);
  Serial.println(percent < 30 ? " %: riega" : " %");
  delay(500);
}
