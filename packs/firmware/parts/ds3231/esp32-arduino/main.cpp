// DS3231 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Si se detuvo, lo pone en hora; luego muestra fecha, hora y temperatura.
#include <Arduino.h>
#include <Wire.h>

const uint8_t DS3231 = 0x68, SECONDS = 0x00, FLAGS = 0x0F, TEMPERATURE = 0x11;

uint8_t toBcd(uint8_t v) { return v / 10 << 4 | v % 10; }
uint8_t fromBcd(uint8_t v) { return (v >> 4) * 10 + (v & 0x0F); }

bool readRegs(uint8_t reg, uint8_t *data, uint8_t n) {
  Wire.beginTransmission(DS3231);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(DS3231, n) != n) return false;
  while (n--) *data++ = Wire.read();
  return true;
}

void setTime(uint8_t year, uint8_t month, uint8_t day, uint8_t weekday, uint8_t hour, uint8_t minute) {
  const uint8_t values[] = {0, minute, hour, weekday, day, month, year};
  Wire.beginTransmission(DS3231);
  Wire.write(SECONDS);
  for (uint8_t v : values) Wire.write(toBcd(v));
  Wire.endTransmission();
  Wire.beginTransmission(DS3231);          // baja la bandera OSF: la hora ya vale
  Wire.write(FLAGS);
  Wire.write((uint8_t)0x08);
  Wire.endTransmission();
}

void two(uint8_t v, char after) {
  if (v < 10) Serial.print('0');
  Serial.print(v);
  Serial.print(after);
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  uint8_t status = 0;
  if (!readRegs(FLAGS, &status, 1)) Serial.println("error: el DS3231 no contesta");
  else if (status & 0x80) {
    Serial.println("ds3231: estuvo detenido, lo pongo en hora");
    setTime(26, 3, 9, 2, 8, 30);           // lunes 9 de marzo de 2026, 08:30: cambia esta línea
  } else Serial.println("ds3231: listo");
}

void loop() {
  uint8_t t[7], c[2];
  if (!readRegs(SECONDS, t, 7) || !readRegs(TEMPERATURE, c, 2)) Serial.println("error: el DS3231 no contesta");
  else {
    Serial.print("20");
    two(fromBcd(t[6]), '-');
    two(fromBcd(t[5] & 0x1F), '-');
    two(fromBcd(t[4]), ' ');
    two(fromBcd(t[2] & 0x3F), ':');
    two(fromBcd(t[1]), ':');
    two(fromBcd(t[0]), ' ');
    Serial.print((int8_t)c[0] + (c[1] >> 6) * 0.25, 2);
    Serial.println(" C");
  }
  delay(1000);
}
