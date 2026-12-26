// INA219 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9, en serie con el positivo de la carga y con su resistencia de 0,1 ohm.
#include <Arduino.h>
#include <Wire.h>

const uint8_t INA219 = 0x40, BUS = 2, POWER = 3, CURRENT = 4, CALIBRATION = 5;
// Cada cuenta de corriente vale 0,1 mA y cada una de potencia, 2 mW.
const uint16_t CAL = 4096;                // 0,04096 / (0,0001 A x 0,1 ohm)

bool write16(uint8_t reg, uint16_t value) {
  Wire.beginTransmission(INA219);
  Wire.write(reg);
  Wire.write(value >> 8);
  Wire.write(value & 0xFF);
  return Wire.endTransmission() == 0;
}

bool read16(uint8_t reg, uint16_t &value) {
  Wire.beginTransmission(INA219);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(INA219, (uint8_t)2) != 2) return false;
  const uint8_t high = Wire.read();
  value = high << 8 | Wire.read();
  return true;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println(write16(CALIBRATION, CAL) ? "ina219: listo" : "error: el INA219 no contesta");
}

void loop() {
  uint16_t bus, current, power;
  if (!read16(BUS, bus) || !read16(CURRENT, current) || !read16(POWER, power)) Serial.println("error: el INA219 no contesta");
  else {
    Serial.print("tension: ");
    Serial.print((bus >> 3) * 0.004, 2);
    Serial.print(" V corriente: ");
    Serial.print((int16_t)current * 0.1, 1);
    Serial.print(" mA potencia: ");
    Serial.print(power * 2.0, 0);
    Serial.println(" mW");
  }
  delay(500);
}
