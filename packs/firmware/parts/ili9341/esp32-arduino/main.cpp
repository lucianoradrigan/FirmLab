// Pantalla ILI9341 en la ESP32-S3-DevKitC-1: MOSI GPIO11, SCK GPIO12, CS GPIO10, DC GPIO9, RST GPIO14. LED (la luz) a 3,3 V.
// Un contador de dos cifras y una barra: solo se repinta lo que cambia.
#include <Arduino.h>
#include <SPI.h>

const uint8_t SELECT = 10, DATA = 9, RESET_PIN = 14;
const uint16_t INK = 0xFFE0, PAPER = 0x0010, BAR = 0x07FF;      // amarillo, azul oscuro y celeste, en RGB565
// Cada cifra, en 3 x 5 cuadros: el bit 14 es el de arriba a la izquierda.
const uint16_t DIGITS[10] = {0x7B6F, 0x2C97, 0x73E7, 0x73CF, 0x5BC9, 0x79CF, 0x79EF, 0x7249, 0x7BEF, 0x7BCF};

void command(uint8_t code) {
  digitalWrite(DATA, LOW);
  SPI.transfer(code);
  digitalWrite(DATA, HIGH);
}
void pair(uint16_t from, uint16_t to) {
  SPI.transfer(from >> 8);
  SPI.transfer(from & 0xFF);
  SPI.transfer(to >> 8);
  SPI.transfer(to & 0xFF);
}
void rect(int x, int y, int w, int h, uint16_t color) {
  digitalWrite(SELECT, LOW);
  command(0x2A);                               // columnas
  pair(x, x + w - 1);
  command(0x2B);                               // filas
  pair(y, y + h - 1);
  command(0x2C);                               // y ahora, los colores
  for (long i = (long)w * h; i > 0; i--) {
    SPI.transfer(color >> 8);
    SPI.transfer(color & 0xFF);
  }
  digitalWrite(SELECT, HIGH);
}
void digit(int x, uint8_t now, uint8_t before) {
  for (uint8_t i = 0; i < 15; i++) {
    const bool on = DIGITS[now] >> (14 - i) & 1;
    if (before > 9 || on != (DIGITS[before] >> (14 - i) & 1)) rect(x + i % 3 * 28, 50 + i / 3 * 28, 26, 26, on ? INK : PAPER);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(SELECT, OUTPUT);
  pinMode(DATA, OUTPUT);
  pinMode(RESET_PIN, OUTPUT);
  digitalWrite(SELECT, HIGH);
  digitalWrite(RESET_PIN, LOW);
  delay(10);
  digitalWrite(RESET_PIN, HIGH);
  delay(120);
  SPI.begin(12, -1, 11);
  SPI.beginTransaction(SPISettings(8000000, MSBFIRST, SPI_MODE0));
  digitalWrite(SELECT, LOW);
  command(0x11);                               // despierta
  delay(120);
  command(0x3A);
  SPI.transfer(0x55);                          // 16 bits por punto
  command(0x36);
  SPI.transfer(0x48);                          // derecha, y sus colores en orden BGR
  digitalWrite(SELECT, HIGH);
  rect(0, 0, 240, 320, PAPER);                 // borra antes de encender
  digitalWrite(SELECT, LOW);
  command(0x29);
  digitalWrite(SELECT, HIGH);
  Serial.println("pantalla: lista");
}

void loop() {
  static uint8_t n = 0, before = 0;
  static bool first = true;
  digit(24, n / 10, first ? 10 : before / 10);
  digit(132, n % 10, first ? 10 : before % 10);
  rect(20, 240, 2 * n + 2, 30, BAR);
  if (n == 0) rect(22, 240, 198, 30, 0x4208);  // la barra vuelve a empezar
  Serial.println(n);
  first = false;
  before = n;
  n = (n + 1) % 100;
  delay(400);
}
