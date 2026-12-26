// BMA530 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9, dirección 0x18. Módulo con regulador de 3,3 V.
#include <Arduino.h>
#include <Wire.h>

const uint8_t BMA = 0x18, CHIP_ID = 0x00, HEALTH = 0x02, DATA = 0x18, CONF_0 = 0x30, CONF_2 = 0x32;
const float LSB_PER_G = 32768.0 / 4;       // con el rango de +-4 g

bool readRegs(uint8_t reg, uint8_t *out, uint8_t n) {
  Wire.beginTransmission(BMA);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(BMA, n) != n) return false;
  for (uint8_t i = 0; i < n; i++) out[i] = Wire.read();
  return true;
}

void write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(BMA);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  uint8_t id = 0, health = 0;
  readRegs(CHIP_ID, &id, 1);
  readRegs(HEALTH, &health, 1);
  Serial.print("id: 0x");
  Serial.print(id, HEX);
  Serial.println(id == 0xC2 && (health & 0x0F) == 0x0F ? " bien" : " no es un BMA530 sano");
  write8(CONF_0, 0x00);                    // se apaga para cambiar el rango
  write8(CONF_2, 0x0D);                    // +-4 g; el resto como venía
  write8(CONF_0, 0x0F);
  delay(20);
}

void loop() {
  uint8_t d[6];
  if (readRegs(DATA, d, 6)) {
    for (uint8_t i = 0; i < 3; i++) {
      const int16_t raw = d[2 * i] | d[2 * i + 1] << 8;
      Serial.print(i == 0 ? "g: " : ", ");
      Serial.print(raw / LSB_PER_G, 2);
    }
    Serial.println();
  } else Serial.println("error: el BMA530 no contesta");
  delay(200);
}
