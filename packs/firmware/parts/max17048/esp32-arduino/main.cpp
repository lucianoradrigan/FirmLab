// MAX17048 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Tensión, carga y ritmo de una celda, y un aviso al 10 %.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = 0x36;

long read16(uint8_t reg) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, (uint8_t)2) != 2) return -1;
  const long high = Wire.read();
  return high << 8 | Wire.read();
}

bool write16(uint8_t reg, uint16_t value) {        // siempre de a 16 bits
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  Wire.write(value >> 8);
  Wire.write(value & 0xFF);
  return Wire.endTransmission() == 0;
}

const uint16_t CONFIG_10 = 0x9700 | (32 - 10);     // compensación de fábrica y alerta al 10 %

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println(write16(0x0C, CONFIG_10) ? "max17048: listo" : "error: el MAX17048 no contesta");
}

void loop() {
  const long volts = read16(0x02), charge = read16(0x04), rate = read16(0x16), config = read16(0x0C);
  if (volts < 0 || charge < 0 || rate < 0 || config < 0) {
    Serial.println("error: el MAX17048 no contesta");
  } else {
    Serial.print("celda: ");
    Serial.print(volts * 78.125e-6, 3);
    Serial.print(" V carga: ");
    Serial.print(charge / 256.0, 1);
    Serial.print(" % ritmo: ");
    Serial.print((int16_t)rate * 0.208, 1);
    Serial.print(" %/h");
    if (config & 0x20) {                           // la alerta queda puesta hasta que se borra
      Serial.print(" POCA CARGA");
      write16(0x0C, CONFIG_10);
    }
    Serial.println();
  }
  delay(1000);
}
