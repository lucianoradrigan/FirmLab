// OBJ-03: lámpara de ambiente. Una LDR mide la luz del cuarto; cuando oscurece, una tira de 8 LED
// WS2812 se enciende de a poco y pasa por tres escenas (cálida, atardecer, arcoíris) con
// transiciones suaves; cuando vuelve la luz, se apaga de a poco. FirmLab, Etapa 23: Uno, ESP32-S3
// y NUCLEO-G474RE.
//
// Conexiones: Uno y NUCLEO: DIN D6, LDR A0. ESP32-S3: DIN 15, LDR 1.
//   LDR: de VCC de la placa a la entrada, y 10 kΩ de la entrada a GND (más luz, más tensión).
//   Tira: 5 V y GND de una fuente propia (hasta 60 mA por LED en blanco total) y GND común; una
//   resistencia de 330 Ω en serie con DIN. Desde una placa de 3,3 V, el dato queda al límite del
//   alto de la WS2812 (0,7 × 5 V = 3,5 V): mejor con un conversor de nivel.
#include <Arduino.h>

#if defined(ARDUINO_ARCH_ESP32)
const uint8_t STRIP_PIN = 15, LDR_PIN = 1;
#else
const uint8_t STRIP_PIN = 6, LDR_PIN = A0;
#endif
const uint8_t LEDS = 8;
const uint8_t MAX_LEVEL = 64;      // un cuarto del brillo: 8 LED en blanco total serían 480 mA
const int DARK_BELOW = 30, LIGHT_ABOVE = 40;   // % de la escala del ADC, con histéresis
const unsigned long SCENE_MS = 8000, FRAME_MS = 20;

// ---- La tira WS2812: 24 bits por LED (verde, rojo, azul), cada bit un pulso de 1,25 µs: alto
// 0,4 µs es un 0 y alto 0,8 µs es un 1. No hay reloj: el tiempo es el dato. ----
uint8_t grb[LEDS * 3];
#if defined(ARDUINO_ARCH_AVR)
// A 16 MHz un bit son 20 ciclos: solo en ensamblador, con las interrupciones apagadas. D6 = PD6.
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
void stripBegin() { pinMode(STRIP_PIN, OUTPUT); }
void stripShow() { ws2812Send(grb, LEDS * 3); }
#elif defined(ARDUINO_ARCH_ESP32)
// El periférico RMT arma los pulsos solo: cada bit es un símbolo (alto, bajo) en ticks de 0,1 µs.
rmt_data_t symbols[LEDS * 24];
void stripBegin() { rmtInit(STRIP_PIN, RMT_TX_MODE, RMT_MEM_NUM_BLOCKS_1, 10000000); }
void stripShow() {
  size_t k = 0;
  for (uint8_t byte : grb)
    for (uint8_t m = 0x80; m; m >>= 1) {
      const bool one = byte & m;
      symbols[k++] = {.duration0 = one ? 8u : 4u, .level0 = 1, .duration1 = one ? 4u : 8u, .level1 = 0};
    }
  rmtWrite(STRIP_PIN, symbols, k, RMT_WAIT_FOR_EVER);
  delayMicroseconds(80);
}
#elif defined(ARDUINO_ARCH_STM32)
// A 170 MHz sobra tiempo: el contador de ciclos (DWT) marca cada borde.
static GPIO_TypeDef *port;
static uint32_t mask;
static inline void waitUntil(uint32_t t) {
  while ((int32_t)(DWT->CYCCNT - t) < 0) {
  }
}
void ws2812Send(const uint8_t *data, size_t n) {
  const uint32_t c = SystemCoreClock / 1000000;          // ciclos por µs
  const uint32_t t0h = c * 400 / 1000, t1h = c * 800 / 1000, bit = c * 1250 / 1000;
  noInterrupts();
  uint32_t start = DWT->CYCCNT;
  for (size_t i = 0; i < n; i++) {
    for (uint8_t m = 0x80; m; m >>= 1) {
      waitUntil(start);
      port->BSRR = mask;                                  // sube
      waitUntil(start + ((data[i] & m) ? t1h : t0h));
      port->BRR = mask;                                   // baja
      start += bit;
    }
  }
  interrupts();
  delayMicroseconds(80);                                  // reset: más de 50 µs en bajo
}
void stripBegin() {
  pinMode(STRIP_PIN, OUTPUT);
  digitalWrite(STRIP_PIN, LOW);
  port = get_GPIO_Port(STM_PORT(digitalPinToPinName(STRIP_PIN)));
  mask = STM_LL_GPIO_PIN(digitalPinToPinName(STRIP_PIN));
  CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;
  DWT->CYCCNT = 0;
  DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;
}
void stripShow() { ws2812Send(grb, LEDS * 3); }
#endif
void setPixel(uint8_t i, uint8_t r, uint8_t g, uint8_t b) {
  grb[i * 3] = g;
  grb[i * 3 + 1] = r;
  grb[i * 3 + 2] = b;
}

struct Color { uint8_t r, g, b; };
const Color WARM = {255, 120, 30}, SUNSET = {255, 40, 90};
const char *const SCENES[] = {"calida", "atardecer", "arcoiris"};

// Un color del círculo cromático (0–255): rojo → verde → azul → rojo.
Color wheel(uint8_t h) {
  if (h < 85) return {(uint8_t)(255 - h * 3), (uint8_t)(h * 3), 0};
  if (h < 170) return {0, (uint8_t)(255 - (h - 85) * 3), (uint8_t)((h - 85) * 3)};
  return {(uint8_t)((h - 170) * 3), 0, (uint8_t)(255 - (h - 170) * 3)};
}
Color mix(Color a, Color b, uint8_t t) {   // t de 0 (todo a) a 255 (todo b)
  return {(uint8_t)(a.r + (b.r - a.r) * t / 255), (uint8_t)(a.g + (b.g - a.g) * t / 255), (uint8_t)(a.b + (b.b - a.b) * t / 255)};
}
Color sceneColor(uint8_t scene, uint8_t i, unsigned long now) {
  if (scene == 0) return WARM;
  if (scene == 1) return mix(WARM, SUNSET, i * 255 / (LEDS - 1));   // degradado a lo largo
  return wheel((uint8_t)(i * 32 + now / 20));                         // el arcoíris corre
}

bool on = false;
uint8_t level = 0;          // brillo actual, de 0 a MAX_LEVEL: sube y baja un paso por cuadro
uint8_t scene = 0, prevScene = 0;
unsigned long sceneAt = 0, lastFrame = 0, lastReport = 0;

int lightPercent() {
  return (int)(analogRead(LDR_PIN) * 100L / 1023);
}

void setup() {
  Serial.begin(115200);
#if defined(ARDUINO_ARCH_ESP32)
  analogReadResolution(10);   // la misma escala que el Uno y la NUCLEO: 0…1023
#endif
  stripBegin();
  stripShow();
  Serial.println(F("OBJ-03 lampara: lista, apagada"));
}

void loop() {
  const unsigned long now = millis();
  const int light = lightPercent();
  if (now - lastReport >= 1000) {
    lastReport = now;
    Serial.print(F("luz: "));
    Serial.print(light);
    Serial.println(F(" %"));
  }
  if (!on && light < DARK_BELOW) {
    on = true;
    scene = prevScene = 0;
    sceneAt = now;
    Serial.print(F("lampara: encendida (luz "));
    Serial.print(light);
    Serial.println(F(" %)"));
    Serial.println(F("escena: calida"));
  } else if (on && light > LIGHT_ABOVE) {
    on = false;
    Serial.println(F("lampara: apagada"));
  }
  if (on && now - sceneAt >= SCENE_MS) {
    prevScene = scene;
    scene = (scene + 1) % 3;
    sceneAt = now;
    Serial.print(F("escena: "));
    Serial.println(SCENES[scene]);
  }
  if (now - lastFrame < FRAME_MS) return;
  lastFrame = now;
  if (on && level < MAX_LEVEL) level++;          // 64 cuadros de 20 ms: 1,3 s para encender
  else if (!on && level > 0) level--;
  // La primera segunda de cada escena mezcla la anterior con la nueva.
  const unsigned long into = now - sceneAt;
  const uint8_t t = into >= 1000 ? 255 : (uint8_t)(into * 255 / 1000);
  for (uint8_t i = 0; i < LEDS; i++) {
    const Color c = mix(sceneColor(prevScene, i, now), sceneColor(scene, i, now), t);
    setPixel(i, c.r * level / 255, c.g * level / 255, c.b * level / 255);
  }
  stripShow();
}
