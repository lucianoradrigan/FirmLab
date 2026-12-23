// FirmLab (Línea T): una tira WS2812B en el Uno, con la misma forma de uso que la librería
// Adafruit_NeoPixel (lo que usan los proyectos de Colegio, no toda). Escrita para FirmLab, sin
// código de Adafruit. Ver ../README.md.
#pragma once
#include <Arduino.h>

#define NEO_GRB 0x52
#define NEO_KHZ800 0x0000

class Adafruit_NeoPixel {
 public:
  Adafruit_NeoPixel(uint16_t count, int16_t pin, uint16_t type = NEO_GRB + NEO_KHZ800);
  ~Adafruit_NeoPixel();
  void begin();
  void show();
  void setPixelColor(uint16_t i, uint8_t r, uint8_t g, uint8_t b);
  void setPixelColor(uint16_t i, uint32_t color);
  void fill(uint32_t color = 0, uint16_t first = 0, uint16_t count = 0);
  void clear();
  /** De 0 a 255, para los colores que se pongan después: llámala en setup(), antes de pintar. */
  void setBrightness(uint8_t brightness) { brightness_ = brightness; }
  uint8_t getBrightness() const { return brightness_; }
  uint16_t numPixels() const { return count_; }
  static uint32_t Color(uint8_t r, uint8_t g, uint8_t b) { return ((uint32_t)r << 16) | ((uint32_t)g << 8) | b; }
  /** Un color de la rueda: hue de 0 a 65535 (rojo, verde, azul y de vuelta al rojo). */
  static uint32_t ColorHSV(uint16_t hue, uint8_t sat = 255, uint8_t val = 255);

 private:
  uint16_t count_;
  uint8_t pin_;
  uint8_t brightness_ = 255;
  uint8_t *grb_;
};
