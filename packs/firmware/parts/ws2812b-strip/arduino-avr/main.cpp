// Tira WS2812B en D6, sin librería. Cada LED recibe 24 bits (verde, rojo, azul; el bit alto
// primero) y pasa el resto al siguiente; un bajo de más de 50 µs fija los colores.
// Tiempos de la hoja: un 0 queda en alto 0,4 µs y un 1, 0,8 µs (±150 ns); cada bit dura 1,25 µs.
// A 16 MHz eso es 20 ciclos por bit: el envío está en ensamblador, con las interrupciones apagadas,
// porque en C el compilador no garantiza los ciclos.
// Alimenta la tira con su fuente de 5 V, limita el brillo y une los GND.
#include <Arduino.h>

const uint8_t LEDS = 8;
uint8_t grb[LEDS * 3];

// Un bit cada 20 ciclos: un 0 baja a los 5 ciclos (0,31 µs) y un 1 a los 13 (0,81 µs).
static void ws2812Send(const uint8_t *data, uint8_t count) {
  const uint8_t hi = PORTD | _BV(PD6);
  const uint8_t lo = PORTD & ~_BV(PD6);
  uint8_t b, bit;
  const uint8_t sreg = SREG;
  cli();
  asm volatile(
      "ld   %[b], %a[p]+      \n\t"
      "ldi  %[bit], 8         \n\t"
      "1:                     \n\t"
      "out  %[port], %[hi]    \n\t"  // sube (ciclo 0)
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "sbrs %[b], 7           \n\t"  // si el bit es 1, salta la bajada temprana
      "out  %[port], %[lo]    \n\t"  // un 0 baja en el ciclo 5
      "lsl  %[b]              \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "out  %[port], %[lo]    \n\t"  // un 1 baja en el ciclo 13
      "dec  %[bit]            \n\t"
      "breq 2f                \n\t"
      "nop                    \n\t"
      "nop                    \n\t"
      "rjmp 1b                \n\t"  // 20 ciclos por bit
      "2:                     \n\t"  // fin del byte: el bit dura 23 ciclos (1,44 µs, en tolerancia)
      "ld   %[b], %a[p]+      \n\t"
      "ldi  %[bit], 8         \n\t"
      "dec  %[n]              \n\t"
      "brne 1b                \n\t"
      : [b] "=&r"(b), [bit] "=&d"(bit), [p] "+e"(data), [n] "+r"(count)
      : [port] "I"(_SFR_IO_ADDR(PORTD)), [hi] "r"(hi), [lo] "r"(lo));
  SREG = sreg;
  delayMicroseconds(80);  // el bajo de reset: más de 50 µs
}

void setPixel(uint8_t i, uint8_t r, uint8_t g, uint8_t b) {
  grb[i * 3] = g;
  grb[i * 3 + 1] = r;
  grb[i * 3 + 2] = b;
}

void setup() {
  Serial.begin(115200);
  pinMode(6, OUTPUT);
  digitalWrite(6, LOW);
  Serial.println(F("tira: un punto que recorre la tira, con brillo bajo"));
}

void loop() {
  static uint8_t pos = 0;
  for (uint8_t i = 0; i < LEDS; i++) setPixel(i, 0, 0, 4);       // fondo azul tenue
  setPixel(pos, 40, 10, 0);                                     // el punto, naranja
  ws2812Send(grb, sizeof grb);
  Serial.print(F("led: "));
  Serial.println(pos);
  pos = (pos + 1) % LEDS;
  delay(250);
}
