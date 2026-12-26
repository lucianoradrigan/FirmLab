// POT-10: la fuente completa. Negocia 9 V por USB-C (STUSB4500), carga según la celda y su temperatura
// (BQ25895), sabe cuánto queda (MAX17048) y corta la carga antes de vaciarla. Sin USB, vive de la celda.
//
// Conexiones: los tres en SDA GPIO8 y SCL GPIO9, con 4,7 k a 3V3; LOAD_ON en GPIO10.
#include <Arduino.h>
#include <Wire.h>

const uint8_t PD = 0x28, CHARGER = 0x6A, GAUGE = 0x36, LOAD_ON = 10;
const int CELL_MA = 1600, CELL_COOL_MA = 800;    // NCR18650B
const float STOP_PCT = 5, BACK_PCT = 10;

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

bool startCharger() {
  bool ok = write8(CHARGER, 0x07, 0x8D);         // sin perro guardián; termina sola; 12 h
  ok &= setCurrent(CELL_COOL_MA);
  ok &= write8(CHARGER, 0x06, (4192 - 3840) / 16 << 2 | 0x02);   // 4,192 V
  ok &= write8(CHARGER, 0x02, 0x70);
  return ok && write8(CHARGER, 0x00, 0x40 | (2000 - 100) / 50);
}

void setup() {
  Serial.begin(115200);
  pinMode(LOAD_ON, OUTPUT);
  Wire.begin(8, 9);
  Serial.printf("\npd: %s\n", ask9V() ? "9 V pedidos" : "no contesta");
  Serial.printf("cargador: %s\n", startCharger() ? "listo" : "no contesta");
}

void loop() {
  static bool load = false;
  uint8_t g[2], r[8];
  const bool gauge = readBytes(GAUGE, 0x04, g, 2);
  const bool charger = readBytes(CHARGER, 0x0B, r, 8);
  if (charger && !(r[3] & 0x7F)) return delay(200);      // el cargador todavía no midió
  // Sin saber cuánto queda, la carga no se prende: es lo seguro.
  const float left = gauge ? (g[0] << 8 | g[1]) / 256.0 : 0;
  if (load ? left < STOP_PCT : left > BACK_PCT) load = !load;
  digitalWrite(LOAD_ON, load);
  if (gauge && charger) {
    const bool usb = r[0] >> 2 & 1;
    const float ts = 21 + (r[5] & 0x7F) * 0.465;
    const bool cool = ts > 68.0;                 // bajo unos 10 C
    if (usb) setCurrent(cool ? CELL_COOL_MA : CELL_MA);
    Serial.printf("%s, %.0f %%, celda %.2f V, carga %d mA, TS %.0f %%, salida %s\n", usb ? "USB" : "celda", left,
                  2.304 + (r[3] & 0x7F) * 0.020, (r[7] & 0x7F) * 50, ts, load ? "prendida" : "cortada");
  } else {
    Serial.println("falta un chip en el bus: salida cortada");
  }
  delay(2000);
}
