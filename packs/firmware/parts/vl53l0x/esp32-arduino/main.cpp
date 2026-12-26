// VL53L0X en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Una medición por vuelta, con los ajustes de encendido del chip.
#include <Arduino.h>
#include <Wire.h>

const uint8_t VL53L0X = 0x29, START = 0x00, CLEAR = 0x0B, DONE = 0x13, RESULT = 0x14, MODEL = 0xC0;

void write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(VL53L0X);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

bool readRegs(uint8_t reg, uint8_t *data, uint8_t n) {
  Wire.beginTransmission(VL53L0X);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(VL53L0X, n) != n) return false;
  while (n--) *data++ = Wire.read();
  return true;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  uint8_t id = 0;
  readRegs(MODEL, &id, 1);
  Serial.println(id == 0xEE ? "vl53l0x: listo" : "error: el VL53L0X no contesta");
}

void loop() {
  uint8_t d[12] = {0}, ready = 0;
  write8(START, 1);
  for (uint8_t i = 0; i < 100 && !(ready & 7); i++) {     // unos 33 ms
    delay(2);
    readRegs(DONE, &ready, 1);
  }
  if (!(ready & 7) || !readRegs(RESULT, d, 12)) Serial.println("error: no terminó de medir");
  else if ((d[0] >> 3 & 0x0F) != 11) Serial.println("distancia: nada a la vista");
  else {
    Serial.print("distancia: ");
    Serial.print(d[10] << 8 | d[11]);
    Serial.println(" mm");
  }
  write8(CLEAR, 1);
  delay(100);
}
