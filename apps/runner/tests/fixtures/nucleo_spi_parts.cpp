// Prueba de la Etapa 27B.3: el RC522 y la ST7789 por SPI1 de la NUCLEO, con SPI.h a secas.
#include <Arduino.h>
#include <SPI.h>

static const int TFT_CS = PB6, TFT_DC = PC7, RC_SS = PA9;

static uint8_t rcRead(uint8_t reg) {
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  digitalWrite(RC_SS, LOW);
  SPI.transfer((uint8_t)(((reg << 1) & 0x7E) | 0x80));
  const uint8_t v = SPI.transfer(0);
  digitalWrite(RC_SS, HIGH);
  SPI.endTransaction();
  return v;
}

static void tft(uint8_t cmd, const uint8_t *data, size_t n) {
  SPI.beginTransaction(SPISettings(16000000, MSBFIRST, SPI_MODE0));
  digitalWrite(TFT_CS, LOW);
  digitalWrite(TFT_DC, LOW);
  SPI.transfer(cmd);
  digitalWrite(TFT_DC, HIGH);
  for (size_t i = 0; i < n; i++) SPI.transfer(data[i]);
  digitalWrite(TFT_CS, HIGH);
  SPI.endTransaction();
}

void setup() {
  Serial.begin(115200);
  for (int p : {TFT_CS, RC_SS, TFT_DC}) { pinMode(p, OUTPUT); digitalWrite(p, HIGH); }
  SPI.begin();
  Serial.print("RC522 VersionReg = 0x");
  Serial.println(rcRead(0x37), HEX);
  tft(0x01, nullptr, 0); delay(150);
  tft(0x11, nullptr, 0); delay(10);
  const uint8_t colmod = 0x55; tft(0x3A, &colmod, 1);
  tft(0x29, nullptr, 0);
  // The 1.9" panel shows columns 35…204 (sim-core st7789.ts, as on the module).
  const uint8_t cols[] = {0, 35, 0, 44}, rows[] = {0, 0, 0, 9};
  tft(0x2A, cols, 4); tft(0x2B, rows, 4);
  static uint8_t red[200];
  for (int i = 0; i < 200; i += 2) { red[i] = 0xF8; red[i + 1] = 0x00; }
  tft(0x2C, red, sizeof red);
  Serial.println("ST7789: 10x10 rojo");
}

void loop() {}
