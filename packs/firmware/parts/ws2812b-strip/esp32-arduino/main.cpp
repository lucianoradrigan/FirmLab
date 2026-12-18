// Tira WS2812B en GPIO15 de la DevKitC-1 con el periférico RMT: cada bit es un símbolo de dos
// tramos (alto y bajo) a 10 MHz (0,1 µs por cuenta): un 0 = 4 alto + 8 bajo, un 1 = 8 + 4
// (0,4/0,8 µs, como pide la hoja). El RMT los saca solo, sin que la CPU cuente ciclos.
// El LED de la placa (GPIO48) es otro WS2812: este ejemplo usa una tira externa.
// Con la tira a 5 V el dato pide 3,5 V y la ESP32 da 3,3 V: usa un conversor de nivel.
#include <Arduino.h>

const int DIN = 15;
const int LEDS = 8;
uint8_t grb[LEDS * 3];
rmt_data_t symbols[LEDS * 24];

void show() {
  size_t k = 0;
  for (uint8_t byte : grb)
    for (uint8_t m = 0x80; m; m >>= 1) {
      const bool one = byte & m;
      symbols[k++] = {.duration0 = one ? 8u : 4u, .level0 = 1, .duration1 = one ? 4u : 8u, .level1 = 0};
    }
  rmtWrite(DIN, symbols, k, RMT_WAIT_FOR_EVER);
  delayMicroseconds(80);                       // reset: más de 50 µs en bajo
}

void setPixel(int i, uint8_t r, uint8_t g, uint8_t b) {
  grb[i * 3] = g;
  grb[i * 3 + 1] = r;
  grb[i * 3 + 2] = b;
}

void setup() {
  Serial.begin(115200);
  if (!rmtInit(DIN, RMT_TX_MODE, RMT_MEM_NUM_BLOCKS_1, 10000000)) Serial.println("RMT: no se pudo iniciar");
  Serial.println("tira: un punto que recorre la tira, con brillo bajo");
}

void loop() {
  static int pos = 0;
  for (int i = 0; i < LEDS; i++) setPixel(i, 0, 0, 4);
  setPixel(pos, 40, 10, 0);
  show();
  Serial.printf("led: %d\n", pos);
  pos = (pos + 1) % LEDS;
  delay(250);
}
