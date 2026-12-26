// Matriz de 8 x 8 con MAX7219 en la ESP32-S3-DevKitC-1: DIN GPIO11, CLK GPIO12, CS GPIO10. VCC a 5 V.
#include <Arduino.h>
#include <SPI.h>

const uint8_t SELECT = 10;
// Cada fila es un byte; el bit alto es el LED de la izquierda.
const uint8_t BIG[8] = {0x66, 0xFF, 0xFF, 0xFF, 0x7E, 0x3C, 0x18, 0x00};
const uint8_t SMALL[8] = {0x00, 0x24, 0x7E, 0x7E, 0x3C, 0x18, 0x00, 0x00};

void send(uint8_t reg, uint8_t value) {
  digitalWrite(SELECT, LOW);
  SPI.transfer(reg);
  SPI.transfer(value);
  digitalWrite(SELECT, HIGH);                  // aquí vale
}
void draw(const uint8_t *rows) {
  for (uint8_t i = 0; i < 8; i++) send(i + 1, rows[i]);
}

void setup() {
  Serial.begin(115200);
  pinMode(SELECT, OUTPUT);
  digitalWrite(SELECT, HIGH);
  SPI.begin(12, -1, 11);
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  send(0x0F, 0);                               // sin prueba
  send(0x09, 0);                               // sin decodificar: son puntos, no cifras
  send(0x0B, 7);                               // las ocho filas
  send(0x0A, 1);                               // poco brillo
  draw(SMALL);
  send(0x0C, 1);                               // despierta, ya con su dibujo
  Serial.println("matriz: lista");
}

void loop() {
  draw(BIG);
  Serial.println("late");
  delay(300);
  draw(SMALL);
  delay(700);
}
