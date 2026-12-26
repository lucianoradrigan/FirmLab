// Pantalla LCD de 16x2 con PCF8574 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9, dirección 0x27.
// La pantalla va a 5 V. En una placa de 3,3 V, SDA y SCL pasan por un adaptador de niveles.
#include <Arduino.h>
#include <Wire.h>

const uint8_t LCD = 0x27, RS = 1, E = 4, LIGHT = 8;

void nibble(uint8_t high, uint8_t rs) {
  Wire.beginTransmission(LCD);
  Wire.write((high & 0xF0) | rs | LIGHT | E);   // la pantalla lee cuando E baja
  Wire.write((high & 0xF0) | rs | LIGHT);
  Wire.endTransmission();
}

void send(uint8_t value, uint8_t rs) {
  nibble(value, rs);
  nibble(value << 4, rs);
  delayMicroseconds(50);
}

void command(uint8_t c) {
  send(c, 0);
  if (c < 4) delay(2);                          // borrar y volver al inicio tardan 1,52 ms
}

void text(uint8_t line, const char *s) {
  command(0x80 | (line ? 0x40 : 0x00));
  while (*s) send(*s++, RS);
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  delay(50);
  for (uint8_t i = 0; i < 3; i++) {             // tres veces 0x3: quede como quede, vuelve a 8 bits
    nibble(0x30, 0);
    delay(5);
  }
  nibble(0x20, 0);                              // y de ahí a 4 bits
  command(0x28);                                // dos líneas
  command(0x0C);                                // encendida, sin cursor
  command(0x06);                                // avanza a la derecha
  command(0x01);
  text(0, "FirmLab");
  Serial.println("lcd: lista");
}

void loop() {
  char line[17];
  snprintf(line, sizeof line, "van %6lu s", millis() / 1000);
  text(1, line);
  delay(250);
}
