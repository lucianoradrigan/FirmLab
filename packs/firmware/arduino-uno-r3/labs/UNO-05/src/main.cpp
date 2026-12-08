// UNO-05: read a potentiometer on A0 with the 10-bit ADC (reference AVcc = 5 V) five times a
// second, and print the raw count and the voltage: V = count × 5.0 / 1023.
#include <Arduino.h>

const uint8_t POT_PIN = A0;        // PC0, ADC channel 0
const float VREF = 5.0;
const unsigned long PERIOD_MS = 200;

void setup() {
  Serial.begin(115200);
  Serial.println(F("UNO-05 ADC on A0"));
}

void loop() {
  int count = analogRead(POT_PIN);
  float volts = count * VREF / 1023.0;
  Serial.print(F("A0 = "));
  Serial.print(count);
  Serial.print(F(" -> "));
  Serial.print(volts, 2);
  Serial.println(F(" V"));
  delay(PERIOD_MS);
}
