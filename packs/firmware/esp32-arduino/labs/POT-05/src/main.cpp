// POT-05: cargar rápido sin pasarse. El STUSB4500 (0x28) pide 9 V al cargador de pared y el BQ25895
// (0x6A) carga. El límite lo pone la hoja de la celda (NCR18650B: 1,625 A; 0,81 A bajo 10 C).
//
// Conexiones: SDA GPIO8, SCL GPIO9, con 4,7 k a 3V3.
#include <Arduino.h>
#include <Wire.h>

const uint8_t PD = 0x28, CHARGER = 0x6A;
const int CELL_MA = 1600, CELL_COOL_MA = 800;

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

// Perfil 2: 9 V y 2 A. Vive en RAM: se pierde al desconectar, la memoria del chip no se toca.
bool ask9V() {
  const uint32_t pdo = (uint32_t)(9000 / 50) << 10 | 2000 / 10;
  bool ok = true;
  for (uint8_t i = 0; i < 4; i++) ok &= write8(PD, 0x89 + i, pdo >> (8 * i));
  ok &= write8(PD, 0x70, 2);                     // usa los perfiles 1 y 2
  ok &= write8(PD, 0x51, 0x0D);                  // mensaje: soft reset...
  return ok && write8(PD, 0x1A, 0x26);           // ...y enviarlo: se negocia de nuevo
}

bool setCurrent(int ma) { return write8(CHARGER, 0x04, ma / 64); }   // REG04: pasos de 64 mA

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println(ask9V() ? "\npd: 9 V pedidos" : "\npd: no contesta");
  bool ok = write8(CHARGER, 0x07, 0x8D);         // sin perro guardián; termina sola; 12 h
  ok &= setCurrent(CELL_COOL_MA);                // empieza suave, hasta saber la temperatura
  ok &= write8(CHARGER, 0x06, (4192 - 3840) / 16 << 2 | 0x02);   // 4,192 V: nunca sobre 4,20
  ok &= write8(CHARGER, 0x02, 0x70);             // mide cada segundo
  ok &= write8(CHARGER, 0x00, 0x40 | (2000 - 100) / 50);         // hasta 2 A del cargador de pared
  Serial.println(ok ? "cargador: listo" : "cargador: no contesta");
}

void loop() {
  uint8_t r[8];                                  // REG0B a REG12
  if (readBytes(CHARGER, 0x0B, r, 8) && r[3] & 0x7F) {   // en cero: todavía no midió
    static const char *STAGE[] = {"en espera", "precarga", "carga rapida", "completa"};
    const float ts = 21 + (r[5] & 0x7F) * 0.465; // REG10: % de REGN; con un 103AT, 25 C es cerca del 58 %
    const bool cool = ts > 68.0;                 // bajo unos 10 C
    setCurrent(cool ? CELL_COOL_MA : CELL_MA);   // el chip no lo hace solo
    Serial.printf("%s: celda %.2f V, %d mA, TS %.0f %%%s\n", STAGE[r[0] >> 3 & 3],
                  2.304 + (r[3] & 0x7F) * 0.020, (r[7] & 0x7F) * 50, ts, cool ? " (fria)" : "");
  }
  delay(2000);
}
