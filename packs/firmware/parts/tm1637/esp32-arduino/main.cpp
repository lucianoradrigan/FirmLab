// Display de 4 dígitos TM1637 en la ESP32-S3-DevKitC-1: CLK GPIO4, DIO GPIO5. Un reloj de minutos y segundos.
#include <Arduino.h>

const uint8_t CLOCK = 4, DATA = 5;
const uint8_t DIGITS[10] = {0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F};

// Nunca se escribe un alto: se suelta el cable y su resistencia lo sube.
void low(uint8_t pin) {
  digitalWrite(pin, LOW);                      // antes de ser salida: ni un instante en alto
  pinMode(pin, OUTPUT);
  delayMicroseconds(5);
}
void release(uint8_t pin) {
  pinMode(pin, INPUT_PULLUP);
  delayMicroseconds(5);
}
void start() { low(DATA); }                    // DIO baja con CLK en alto
void stop() {
  low(CLOCK);
  low(DATA);
  release(CLOCK);
  release(DATA);                               // DIO sube con CLK en alto
}
bool send(uint8_t value) {                     // true: el chip contestó
  for (uint8_t i = 0; i < 8; i++) {
    low(CLOCK);
    if (value >> i & 1) release(DATA);
    else low(DATA);
    release(CLOCK);
  }
  low(CLOCK);
  release(DATA);
  release(CLOCK);
  const bool ok = digitalRead(DATA) == LOW;
  low(CLOCK);
  return ok;
}

bool show(uint8_t left, uint8_t right, bool colon) {
  start();
  bool ok = send(0x40);                        // escribir, y avanzar solo
  stop();
  start();
  ok &= send(0xC0);                            // desde el primer dígito
  ok &= send(DIGITS[left / 10]);
  ok &= send(DIGITS[left % 10] | (colon ? 0x80 : 0));
  ok &= send(DIGITS[right / 10]);
  ok &= send(DIGITS[right % 10]);
  stop();
  start();
  ok &= send(0x88 | 2);                        // encendido, brillo 2 de 7
  stop();
  return ok;
}

void setup() {
  Serial.begin(115200);
  release(CLOCK);
  release(DATA);
  Serial.println("display: listo");
}

void loop() {
  static unsigned long next = 0;
  static uint16_t half = 0;                    // medios segundos
  while ((long)(millis() - next) < 0) {}
  next += 500;
  const uint16_t s = half / 2;
  if (!show(s / 60 % 100, s % 60, half % 2 == 0)) Serial.println("error: el TM1637 no contesta");
  else if (half % 10 == 0) Serial.println(s);
  half++;
}
