// Transceptor RS-485 MAX485 en la ESP32-S3-DevKitC-1: RO GPIO18, DI GPIO17, DE GPIO16 (con RE unido). Modbus RTU a 9600 baudios.
// Le pide al equipo 1 su registro 0, en décimas de grado.
#include <Arduino.h>

const uint8_t RX_PIN = 18, TX_PIN = 17, TALK = 16;
HardwareSerial &line = Serial1;

uint16_t crc16(const uint8_t *b, uint8_t n) {
  uint16_t crc = 0xFFFF;
  while (n--) {
    crc ^= *b++;
    for (uint8_t i = 0; i < 8; i++) crc = crc & 1 ? crc >> 1 ^ 0xA001 : crc >> 1;
  }
  return crc;
}

// Lee un registro. false: no contestó, o llegó mal.
bool readRegister(uint8_t id, uint16_t reg, int16_t &value) {
  uint8_t ask[8] = {id, 3, (uint8_t)(reg >> 8), (uint8_t)reg, 0, 1};
  const uint16_t crc = crc16(ask, 6);
  ask[6] = crc & 0xFF;                         // el byte bajo va primero
  ask[7] = crc >> 8;
  while (line.available()) line.read();
  digitalWrite(TALK, HIGH);
  line.write(ask, sizeof ask);
  line.flush();                                // hasta que salga el último bit
  digitalWrite(TALK, LOW);                     // y a escuchar
  uint8_t b[7], n = 0;
  for (unsigned long t = millis(); millis() - t < 100 && n < 7;)
    if (line.available()) b[n++] = line.read();
  if (n < 7 || b[0] != id || b[1] != 3 || crc16(b, 5) != (uint16_t)(b[5] | b[6] << 8)) return false;
  value = b[3] << 8 | b[4];
  return true;
}

void setup() {
  pinMode(TALK, OUTPUT);
  digitalWrite(TALK, LOW);
  Serial.begin(115200);
  line.begin(9600, SERIAL_8N1, RX_PIN, TX_PIN);
  Serial.println("rs485: listo");
}

void loop() {
  int16_t tenths;
  if (readRegister(1, 0, tenths)) {
    Serial.print("temperatura: ");
    Serial.println(tenths / 10.0, 1);
  } else Serial.println("error: el equipo 1 no contesta");
  delay(1000);
}
