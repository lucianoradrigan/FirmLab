// Registro 74HC595 con ocho LED en la NUCLEO-G474RE: SER D4, SRCLK D5, RCLK D6.
#include <Arduino.h>

const uint8_t DATA = D4, CLOCK = D5, LATCH = D6;

void show(uint8_t value) {
  digitalWrite(LATCH, LOW);
  shiftOut(DATA, CLOCK, MSBFIRST, value);      // el primero termina en QH
  digitalWrite(LATCH, HIGH);                   // y ahora se ven los ocho
}

void setup() {
  Serial.begin(115200);
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(LATCH, OUTPUT);
  show(0);
  Serial.println("74hc595: listo");
}

void loop() {
  for (uint8_t i = 0; i < 8; i++) {            // un LED que pasa
    show(1 << i);
    delay(100);
  }
  for (int n = 0; n < 16; n++) {               // y una cuenta en binario
    show(n);
    delay(150);
  }
  Serial.println("otra vez");
}
