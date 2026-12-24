// UNO-06: why does garbage come out? One readable line per second, at the speed of BAUD. The text is
// always right when it leaves the chip: what you read depends on the speed the monitor listens at.
#include <Arduino.h>

const unsigned long BAUD = 9600;

unsigned int number = 0;

void setup() {
  Serial.begin(BAUD);
  Serial.print(F("UNO-06 a "));
  Serial.print(BAUD);
  Serial.println(F(" baudios, 8N1"));
}

void loop() {
  number++;
  Serial.print(F("linea "));
  Serial.print(number);
  Serial.println(F(": texto limpio"));
  delay(1000);
}
