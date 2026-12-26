// Pantalla OLED SSD1306 de 128x64 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9, dirección 0x3C.
// Dibuja en memoria (1024 bytes, un bit por punto) y manda la pantalla completa.
#include <Arduino.h>
#include <Wire.h>

const uint8_t OLED = 0x3C;
uint8_t screen[1024];                       // 8 franjas de 128 columnas; el bit 0 es el de arriba
const uint8_t LETTERS[7][5] = {               // F i r m L a b, por columnas
    {0x7F, 0x09, 0x09, 0x09, 0x01},
    {0x00, 0x44, 0x7D, 0x40, 0x00},
    {0x7C, 0x08, 0x04, 0x04, 0x08},
    {0x7C, 0x04, 0x18, 0x04, 0x78},
    {0x7F, 0x40, 0x40, 0x40, 0x40},
    {0x20, 0x54, 0x54, 0x54, 0x78},
    {0x7F, 0x48, 0x44, 0x44, 0x38}};

void command(uint8_t c) {
  Wire.beginTransmission(OLED);
  Wire.write(0x00);                         // lo que sigue son comandos
  Wire.write(c);
  if (Wire.endTransmission() != 0) Serial.println("error: la pantalla no contesta");
}

void dot(int x, int y) {
  if (x >= 0 && x < 128 && y >= 0 && y < 64) screen[(y / 8) * 128 + x] |= 1 << (y % 8);
}

void show() {
  const uint8_t whole[] = {0x21, 0, 127, 0x22, 0, 7};   // toda la pantalla
  for (uint8_t c : whole) command(c);
  for (int i = 0; i < 1024; i += 16) {       // de a 16: el Uno guarda 32 bytes por envío
    Wire.beginTransmission(OLED);
    Wire.write(0x40);                       // lo que sigue son puntos
    Wire.write(screen + i, 16);
    Wire.endTransmission();
  }
}

void word2x(int x, int y) {                  // "FirmLab" al doble de tamaño
  for (uint8_t n = 0; n < 7; n++)
    for (uint8_t c = 0; c < 5; c++)
      for (uint8_t r = 0; r < 14; r++)
        if (LETTERS[n][c] >> (r / 2) & 1) {
          dot(x + n * 12 + c * 2, y + r);
          dot(x + n * 12 + c * 2 + 1, y + r);
        }
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Wire.setClock(400000);
  const uint8_t init[] = {0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0xD3, 0x00, 0x40, 0x8D, 0x14, 0x20, 0x00,
                          0xA1, 0xC8, 0xDA, 0x12, 0x81, 0x7F, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0xAF};
  for (uint8_t c : init) command(c);        // 8D 14 prende la bomba de carga; AF, la pantalla
  Serial.println("oled: lista");
}

void loop() {
  static uint8_t frame = 0;
  memset(screen, 0, sizeof screen);
  for (int x = 0; x < 128; x++) dot(x, 0), dot(x, 63);
  for (int y = 0; y < 64; y++) dot(0, y), dot(127, y);
  word2x(22, 8);
  for (int x = 4; x < 124; x++) dot(x, 42 + lround(12 * sin((x + frame) * 0.1)));
  show();
  frame += 4;
  if (frame % 40 == 0) Serial.println("oled: diez cuadros mas");
}
