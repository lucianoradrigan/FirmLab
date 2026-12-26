// Nivel de un estanque: programa hecho por FirmLab desde su tabla de registros.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = 0x2A;
const uint8_t REG_ID = 0x00;     // 1 byte, solo se lee
const uint8_t REG_CTRL = 0x01;   // 1 byte, se lee y se escribe
const uint8_t REG_LEVEL = 0x02;  // 2 bytes, solo se lee
const uint8_t REG_TEMP = 0x04;   // 2 bytes, solo se lee
const uint8_t REG_LIMIT = 0x06;  // 2 bytes, se lee y se escribe
const bool MSB_FIRST = false, LSB_FIRST = true;

// Lee un registro de uno o dos bytes. false: el chip no contesta.
bool readChip(uint8_t reg, uint8_t count, bool lowFirst, uint16_t &value) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, count) != count) return false;
  value = Wire.read();
  if (count == 2) value = lowFirst ? value | Wire.read() << 8 : value << 8 | Wire.read();
  return true;
}
bool writeChip(uint8_t reg, uint8_t count, bool lowFirst, uint16_t value) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (count == 2) Wire.write(lowFirst ? value & 0xFF : value >> 8);
  Wire.write(count == 2 && lowFirst ? value >> 8 : value & 0xFF);
  return Wire.endTransmission() == 0;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);                         // SDA y SCL
  if (!writeChip(REG_CTRL, 1, MSB_FIRST, 0x01)) Serial.println(F("error: el chip no contesta"));
}

void loop() {
  uint16_t raw;
  if (readChip(REG_ID, 1, MSB_FIRST, raw)) {
    Serial.print(F("ID: "));
    Serial.println(raw, HEX);
  } else Serial.println(F("error: el chip no contesta"));
  if (readChip(REG_CTRL, 1, MSB_FIRST, raw)) {
    Serial.print(F("CTRL: "));
    Serial.println(raw, HEX);
  } else Serial.println(F("error: el chip no contesta"));
  if (readChip(REG_LEVEL, 2, MSB_FIRST, raw)) {
    Serial.print(F("LEVEL: "));
    Serial.println(raw * 0.1, 1);
  } else Serial.println(F("error: el chip no contesta"));
  if (readChip(REG_TEMP, 2, MSB_FIRST, raw)) {
    Serial.print(F("TEMP: "));
    Serial.println((int16_t)raw * 0.0625, 2);
  } else Serial.println(F("error: el chip no contesta"));
  if (readChip(REG_LIMIT, 2, MSB_FIRST, raw)) {
    Serial.print(F("LIMIT: "));
    Serial.println(raw, HEX);
  } else Serial.println(F("error: el chip no contesta"));
  delay(1000);
}
