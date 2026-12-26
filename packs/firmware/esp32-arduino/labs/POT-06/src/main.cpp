// POT-06: dos celdas en serie con el BQ25887 (0x6B). La suma puede estar bien con una celda pasada:
// aquí se lee cada una, y el chip descarga un poco la más alta mientras carga.
//
// Conexiones: SDA GPIO8, SCL GPIO9, con 4,7 k a 3V3.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHARGER = 0x6B;

bool write8(uint8_t dev, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(dev);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readBytes(uint8_t dev, uint8_t reg, uint8_t *out, uint8_t n) {
  Wire.beginTransmission(dev);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(dev, n) != n) return false;
  for (uint8_t i = 0; i < n; i++) out[i] = Wire.read();
  return true;
}

int read16(uint8_t reg) {                        // el ADC del chip: 1 mV o 1 mA por cuenta
  uint8_t b[2] = {0, 0};
  readBytes(CHARGER, reg, b, 2);
  return b[0] << 8 | b[1];
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  bool ok = write8(CHARGER, 0x05, 0x8D);         // sin perro guardián; termina sola; temporizador
  ok &= write8(CHARGER, 0x00, 0xA0);             // 4,20 V por celda
  ok &= write8(CHARGER, 0x01, 0x54);             // 1,0 A
  ok &= write8(CHARGER, 0x15, 0x80);             // ADC sin parar
  uint8_t cb = 0;
  ok &= readBytes(CHARGER, 0x2A, &cb, 1);
  ok &= write8(CHARGER, 0x2A, cb | 0x40);        // balance automático
  Serial.println(ok ? "\ncargador: listo" : "\ncargador: no contesta");
}

void loop() {
  const int pack = read16(0x1D), top = read16(0x1F), bottom = read16(0x26);
  if (!pack) return delay(200);                  // el chip todavía no midió
  uint8_t cb = 0;
  readBytes(CHARGER, 0x2A, &cb, 1);              // bit 5: está balanceando
  Serial.printf("pack %d mV = %d + %d, diferencia %d mV%s\n", pack, top, bottom, abs(top - bottom),
                !(cb & 0x20) ? "" : top > bottom ? ", baja la de arriba" : ", baja la de abajo");
  if (max(top, bottom) > 4250) Serial.println("PELIGRO: una celda sobre 4,25 V");
  delay(2000);
}
