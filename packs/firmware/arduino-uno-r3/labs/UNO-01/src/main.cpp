// UNO-01: blink the on-board LED L (D13, PB5 on the ATmega328P) once per second, and say so on
// the serial monitor (115200 baud, through the ATmega16U2 USB-serial bridge).
#include <Arduino.h>

const uint8_t LED_PIN = LED_BUILTIN;   // D13 on the Uno R3
const unsigned long HALF_PERIOD_MS = 500;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println(F("UNO-01 blink: LED L on D13"));
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println(F("LED on"));
  delay(HALF_PERIOD_MS);
  digitalWrite(LED_PIN, LOW);
  Serial.println(F("LED off"));
  delay(HALF_PERIOD_MS);
}
