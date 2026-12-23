#include "Adafruit_NeoPixel.h"

Adafruit_NeoPixel::Adafruit_NeoPixel(uint16_t count, int16_t pin, uint16_t) : count_(count), pin_(pin), grb_((uint8_t *)calloc(count, 3)) {}
Adafruit_NeoPixel::~Adafruit_NeoPixel() { free(grb_); }

void Adafruit_NeoPixel::begin() {
  pinMode(pin_, OUTPUT);
  digitalWrite(pin_, LOW);
}

void Adafruit_NeoPixel::setPixelColor(uint16_t i, uint8_t r, uint8_t g, uint8_t b) {
  if (i >= count_ || !grb_) return;
  // El brillo se aplica al guardar: al enviar no hay tiempo de calcular nada entre dos bytes.
  const uint16_t k = brightness_ + 1;
  grb_[i * 3] = (g * k) >> 8;
  grb_[i * 3 + 1] = (r * k) >> 8;
  grb_[i * 3 + 2] = (b * k) >> 8;
}

void Adafruit_NeoPixel::setPixelColor(uint16_t i, uint32_t c) { setPixelColor(i, c >> 16, c >> 8, c); }

void Adafruit_NeoPixel::fill(uint32_t color, uint16_t first, uint16_t count) {
  const uint16_t end = count == 0 ? count_ : first + count;
  for (uint16_t i = first; i < end; i++) setPixelColor(i, color);
}

void Adafruit_NeoPixel::clear() { fill(0); }

uint32_t Adafruit_NeoPixel::ColorHSV(uint16_t hue, uint8_t sat, uint8_t val) {
  // Seis tramos de 256 pasos: en cada uno sube o baja un solo color.
  const uint16_t h = ((uint32_t)hue * 1536) >> 16;
  const uint8_t up = h & 255, down = 255 - up;
  uint8_t c[3];
  switch (h >> 8) {
    case 0: c[0] = 255; c[1] = up; c[2] = 0; break;
    case 1: c[0] = down; c[1] = 255; c[2] = 0; break;
    case 2: c[0] = 0; c[1] = 255; c[2] = up; break;
    case 3: c[0] = 0; c[1] = down; c[2] = 255; break;
    case 4: c[0] = up; c[1] = 0; c[2] = 255; break;
    default: c[0] = 255; c[1] = 0; c[2] = down; break;
  }
  for (uint8_t &x : c) x = ((uint16_t)(x * (uint16_t)sat / 255 + (255 - sat)) * val) / 255;
  return Color(c[0], c[1], c[2]);
}

// Un bit cada 20 ciclos (1,25 µs a 16 MHz): un 0 queda en alto 5 ciclos (0,31 µs) y un 1, unos 13
// (0,81 µs). En ensamblador y sin interrupciones, porque en C el compilador no garantiza los ciclos.
void Adafruit_NeoPixel::show() {
  if (!grb_ || !count_) return;
  volatile uint8_t *port = portOutputRegister(digitalPinToPort(pin_));
  const uint8_t mask = digitalPinToBitMask(pin_);
  const uint8_t *data = grb_;
  uint16_t left = count_ * 3;
  const uint8_t sreg = SREG;
  cli();
  const uint8_t hi = *port | mask, lo = *port & ~mask;
  uint8_t b, bit;
  asm volatile(
      "1:                     \n\t"
      "ld   %[b], %a[p]+      \n\t"
      "ldi  %[bit], 8         \n\t"
      "2:                     \n\t"
      "st   %a[port], %[hi]   \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "sbrs %[b], 7           \n\t"
      "st   %a[port], %[lo]   \n\t"  // un 0 baja aquí
      "lsl  %[b]              \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "st   %a[port], %[lo]   \n\t"  // un 1 baja aquí
      "dec  %[bit]            \n\t"
      "brne 2b                \n\t"
      "sbiw %[n], 1           \n\t"
      "brne 1b                \n\t"
      : [b] "=&r"(b), [bit] "=&d"(bit), [p] "+e"(data), [n] "+w"(left)
      : [port] "e"(port), [hi] "r"(hi), [lo] "r"(lo));
  SREG = sreg;
  delayMicroseconds(80);  // el bajo que fija los colores: más de 50 µs
}
