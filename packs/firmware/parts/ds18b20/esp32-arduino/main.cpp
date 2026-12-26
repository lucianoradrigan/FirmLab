// DS18B20 en la ESP32-S3-DevKitC-1: DQ GPIO4, con 4,7 kohm entre DQ y la alimentación.
#include <Arduino.h>

const uint8_t DQ = 4;

void low() {                      // baja el cable
  digitalWrite(DQ, LOW);
  pinMode(DQ, OUTPUT);
}
void letGo() { pinMode(DQ, INPUT); }   // lo suelta: sube por la resistencia

bool reset() {                    // true: un sensor contestó
  letGo();
  delayMicroseconds(10);
  if (digitalRead(DQ) == LOW) return false;   // sin su resistencia el cable no sube
  low();
  delayMicroseconds(480);
  noInterrupts();
  letGo();
  delayMicroseconds(70);
  const bool here = digitalRead(DQ) == LOW;
  interrupts();
  delayMicroseconds(410);
  return here;
}

void writeByte(uint8_t value) {
  for (uint8_t i = 0; i < 8; i++, value >>= 1) {
    noInterrupts();
    low();
    delayMicroseconds(value & 1 ? 4 : 65);
    letGo();
    interrupts();
    delayMicroseconds(value & 1 ? 62 : 5);
  }
}

uint8_t readByte() {
  uint8_t value = 0;
  for (uint8_t i = 0; i < 8; i++) {
    noInterrupts();
    low();
    delayMicroseconds(2);
    letGo();
    delayMicroseconds(6);
    if (digitalRead(DQ)) value |= 1 << i;
    interrupts();
    delayMicroseconds(55);
  }
  return value;
}

uint8_t crc8(const uint8_t *data, uint8_t n) {
  uint8_t crc = 0;
  while (n--) {
    uint8_t b = *data++;
    for (uint8_t i = 0; i < 8; i++, b >>= 1) crc = (crc ^ b) & 1 ? (crc >> 1) ^ 0x8C : crc >> 1;
  }
  return crc;
}

void setup() {
  Serial.begin(115200);
  Serial.println("ds18b20: listo");
}

void loop() {
  if (!reset()) {
    Serial.println("error: nadie contesta (revisa la resistencia de 4,7 kohm)");
    delay(1000);
    return;
  }
  writeByte(0xCC);                // para el único sensor del cable
  writeByte(0x44);                // convertir
  delay(750);                     // 12 bits: hasta 750 ms
  uint8_t data[9];
  reset();
  writeByte(0xCC);
  writeByte(0xBE);                // leer su memoria
  for (uint8_t &b : data) b = readByte();
  if (crc8(data, 8) != data[8]) Serial.println("error: la suma no calza");
  else {
    Serial.print("temperatura: ");
    Serial.println((int16_t)(data[1] << 8 | data[0]) / 16.0, 2);
  }
  delay(250);
}
