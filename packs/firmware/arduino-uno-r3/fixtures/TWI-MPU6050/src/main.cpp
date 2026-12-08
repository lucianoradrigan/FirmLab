// TWI-MPU6050: the avr8js TWI test (Etapa 13.7), not a lab. Reads an MPU-6050 with Wire the way a
// student's sketch would: WHO_AM_I, wake it, then the three accelerations every 100 ms.
// Register numbers: InvenSense RM-MPU-6000A-00 (0x75 WHO_AM_I, 0x6B PWR_MGMT_1, 0x3B ACCEL_XOUT_H).
#include <Arduino.h>
#include <Wire.h>

const uint8_t MPU = 0x68;

static uint8_t readReg(uint8_t reg) {
  Wire.beginTransmission(MPU);
  Wire.write(reg);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (uint8_t)1);
  return Wire.available() ? Wire.read() : 0xFF;
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Serial.print("WHO_AM_I 0x");
  Serial.println(readReg(0x75), HEX);
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0);
  Serial.print("wake ");
  Serial.println(Wire.endTransmission());
}

void loop() {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, (uint8_t)6);
  int16_t a[3];
  for (int i = 0; i < 3; i++) {
    int16_t hi = Wire.read();
    a[i] = (hi << 8) | Wire.read();
  }
  Serial.print("accel ");
  Serial.print(a[0]);
  Serial.print(' ');
  Serial.print(a[1]);
  Serial.print(' ');
  Serial.println(a[2]);
  delay(100);
}
