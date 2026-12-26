// Interruptor Hall A3144 en la ESP32-S3-DevKitC-1: OUT GPIO4, con el pull-up de la placa. Cuenta las pasadas del imán.
#include <Arduino.h>
#ifndef IRAM_ATTR
#define IRAM_ATTR
#endif

const uint8_t OUT = 4;
volatile unsigned long passes = 0;

void IRAM_ATTR magnet() { passes = passes + 1; }

void setup() {
  Serial.begin(115200);
  pinMode(OUT, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(OUT), magnet, FALLING);
  Serial.println("hall: listo");
}

void loop() {
  static unsigned long shown = 0;
  noInterrupts();
  const unsigned long now = passes;
  interrupts();
  if (now != shown) {
    shown = now;
    Serial.print("pasadas del iman: ");
    Serial.println(now);
  }
}
