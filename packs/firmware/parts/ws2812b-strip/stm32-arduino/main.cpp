// Tira WS2812B en la NUCLEO-G474RE (D6 = PB10) con STM32duino. A 170 MHz los tiempos de la hoja
// (0,4 µs / 0,8 µs en alto, 1,25 µs por bit) se miden con el contador de ciclos DWT, con las
// interrupciones apagadas. El alto de 3,3 V queda bajo el 0,7·VDD que pide la tira a 5 V:
// usa un conversor de nivel (74AHCT125). La tira va con su propia fuente; GND común.
#include <Arduino.h>

const uint32_t DIN = D6;
const uint8_t LEDS = 8;
uint8_t grb[LEDS * 3];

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

void setPixel(uint8_t i, uint8_t r, uint8_t g, uint8_t b) {
  grb[i * 3] = g;
  grb[i * 3 + 1] = r;
  grb[i * 3 + 2] = b;
}

void setup() {
  Serial.begin(115200);
  pinMode(DIN, OUTPUT);
  digitalWrite(DIN, LOW);
  port = get_GPIO_Port(STM_PORT(digitalPinToPinName(DIN)));
  mask = STM_LL_GPIO_PIN(digitalPinToPinName(DIN));
  CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;        // enciende el contador de ciclos
  DWT->CYCCNT = 0;
  DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;
  Serial.println("tira: un punto que recorre la tira, con brillo bajo");
}

void loop() {
  static uint8_t pos = 0;
  for (uint8_t i = 0; i < LEDS; i++) setPixel(i, 0, 0, 4);
  setPixel(pos, 40, 10, 0);
  ws2812Send(grb, sizeof grb);
  Serial.print("led: ");
  Serial.println(pos);
  pos = (pos + 1) % LEDS;
  delay(250);
}
