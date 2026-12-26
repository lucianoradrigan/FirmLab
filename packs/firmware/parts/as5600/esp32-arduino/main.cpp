// AS5600 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Lee el estado del imán y el ángulo, y cuenta las vueltas.
#include <Arduino.h>
#include <Wire.h>

const uint8_t AS5600 = 0x36, MAGNET = 0x0B, RAW_ANGLE = 0x0C;

int read16(uint8_t reg) {
  Wire.beginTransmission(AS5600);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return -1;
  if (Wire.requestFrom(AS5600, (uint8_t)2) != 2) return -1;
  const int high = Wire.read();
  return high << 8 | Wire.read();
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println("as5600: listo");
}

void loop() {
  static int last = -1;
  static long turns = 0;
  const int status = read16(MAGNET - 1);      // MAGNET queda en el byte bajo
  const int raw = read16(RAW_ANGLE);
  if (status < 0 || raw < 0) Serial.println("error: el AS5600 no contesta");
  else if (!(status & 0x20)) Serial.println("sin iman: el angulo no vale");
  else {
    const int now = raw & 0x0FFF;
    if (last >= 0 && now - last > 2048) turns--;     // de 0 a 359: una vuelta hacia atrás
    if (last >= 0 && last - now > 2048) turns++;
    last = now;
    Serial.print("angulo: ");
    Serial.print(now * 360.0 / 4096, 1);
    Serial.print(" vueltas: ");
    Serial.print(turns);
    if (status & 0x10) Serial.print(" (iman lejos)");
    if (status & 0x08) Serial.print(" (iman muy cerca)");
    Serial.println();
  }
  delay(100);
}
