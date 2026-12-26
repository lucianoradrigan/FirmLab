// BH1750 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Mide sin parar en alta resolución (1 lx, 120 ms).
#include <Arduino.h>
#include <Wire.h>

const uint8_t BH1750 = 0x23, CONTINUOUS_HIGH = 0x10;

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Wire.beginTransmission(BH1750);
  Wire.write(CONTINUOUS_HIGH);
  const bool ok = Wire.endTransmission() == 0;
  Serial.println(ok ? "bh1750: listo" : "error: el BH1750 no contesta");
  delay(180);                             // la primera medición, como máximo
}

void loop() {
  if (Wire.requestFrom(BH1750, (uint8_t)2) != 2) Serial.println("error: el BH1750 no contesta");
  else {
    const uint8_t high = Wire.read();
    const uint16_t count = high << 8 | Wire.read();
    Serial.print("luz: ");
    Serial.print(count / 1.2, 0);
    Serial.println(count == 0xFFFF ? " lx (al tope)" : " lx");
  }
  delay(250);
}
