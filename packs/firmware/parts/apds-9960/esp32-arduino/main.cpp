// APDS-9960 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Gestos, y cada segundo la proximidad y la luz.
#include <Arduino.h>
#include <Wire.h>

const uint8_t APDS = 0x39;

bool writeReg(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(APDS);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readRegs(uint8_t reg, uint8_t *data, uint8_t n) {
  Wire.beginTransmission(APDS);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(APDS, n) != n) return false;
  for (uint8_t i = 0; i < n; i++) data[i] = Wire.read();
  return true;
}

// Lee la pasada guardada y compara el momento medio en que la vio cada ojo.
const char *readGesture() {
  float sum[4] = {0, 0, 0, 0}, moment[4] = {0, 0, 0, 0};       // arriba, abajo, izquierda, derecha
  uint8_t waiting = 0, eyes[4];
  int i = 0;
  while (i < 64 && readRegs(0xAE, &waiting, 1) && waiting > 0)
    for (; waiting > 0; waiting--, i++) {
      if (!readRegs(0xFC, eyes, 4)) return "error: el APDS-9960 no contesta";
      for (uint8_t k = 0; k < 4; k++) {
        sum[k] += eyes[k];
        moment[k] += (float)eyes[k] * i;
      }
    }
  for (uint8_t k = 0; k < 4; k++) moment[k] /= max(sum[k], 1.0f);
  const float vertical = moment[1] - moment[0], horizontal = moment[3] - moment[2];
  if (max(fabs(vertical), fabs(horizontal)) < 1) return "gesto: no se entiende";
  if (fabs(vertical) > fabs(horizontal)) return vertical > 0 ? "gesto: arriba" : "gesto: abajo";
  return horizontal > 0 ? "gesto: izquierda" : "gesto: derecha";
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  uint8_t id = 0;
  if (!readRegs(0x92, &id, 1)) Serial.println("error: el APDS-9960 no contesta");
  writeReg(0x81, 219);            // luz: 37 pasos de 2,78 ms, unos 100 ms
  writeReg(0x8E, 0x87);           // proximidad: 8 destellos de 16 us
  writeReg(0x8F, 0x09);           // proximidad x4, luz x4
  writeReg(0xA0, 40);             // empieza a mirar gestos con 40 de proximidad
  writeReg(0xA1, 30);             // y termina con 30
  writeReg(0xA6, 0x87);           // gestos: 8 destellos de 16 us
  writeReg(0x80, 0x47);           // encendido: luz, proximidad y gestos
  Serial.print("apds9960: listo, chip 0x");
  Serial.println(id, HEX);
}

void loop() {
  static unsigned long shown = 0;
  uint8_t flags = 0, light[2], near;
  if (readRegs(0xAF, &flags, 1) && flags & 1) Serial.println(readGesture());
  if (millis() - shown >= 1000) {
    shown = millis();
    if (readRegs(0x9C, &near, 1) && readRegs(0x94, light, 2)) {
      Serial.print("proximidad: ");
      Serial.print(near);
      Serial.print(" luz: ");
      Serial.println((uint16_t)(light[1] << 8 | light[0]));
    } else Serial.println("error: el APDS-9960 no contesta");
  }
  delay(20);
}
