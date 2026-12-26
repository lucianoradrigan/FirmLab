// SHT31 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Una medición de alta repetibilidad cada segundo, con sus sumas.
#include <Arduino.h>
#include <Wire.h>

const uint8_t SHT31 = 0x44;

bool command(uint16_t code) {
  Wire.beginTransmission(SHT31);
  Wire.write(code >> 8);
  Wire.write(code & 0xFF);
  return Wire.endTransmission() == 0;
}

uint8_t crc8(const uint8_t *data) {        // polinomio 0x31, desde 0xFF, sobre dos bytes
  uint8_t crc = 0xFF;
  for (uint8_t n = 0; n < 2; n++) {
    crc ^= data[n];
    for (uint8_t i = 0; i < 8; i++) crc = crc & 0x80 ? crc << 1 ^ 0x31 : crc << 1;
  }
  return crc;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println("sht31: listo");
}

void loop() {
  uint8_t d[6];
  const bool asked = command(0x2400);     // una medición, sin retener el reloj
  delay(16);                              // tarda 15 ms como máximo
  if (!asked || Wire.requestFrom(SHT31, (uint8_t)6) != 6) Serial.println("error: el SHT31 no contesta");
  else {
    for (uint8_t &b : d) b = Wire.read();
    if (crc8(d) != d[2] || crc8(d + 3) != d[5]) Serial.println("error: la suma no calza");
    else {
      Serial.print("temperatura: ");
      Serial.print(-45 + 175 * ((d[0] << 8 | d[1]) & 0xFFFFL) / 65535.0, 1);
      Serial.print(" humedad: ");
      Serial.println(100 * ((d[3] << 8 | d[4]) & 0xFFFFL) / 65535.0, 1);
    }
  }
  delay(984);
}
