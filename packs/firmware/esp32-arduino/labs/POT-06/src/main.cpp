// POT-06: dos celdas en serie con el BQ25887 (0x6B). La suma puede estar bien con una celda pasada:
// aquí se lee cada una, y el chip descarga un poco la más alta mientras carga. Con una celda sobre 4,25 V
// el programa corta la carga y no la reanuda solo, ni al reiniciarse.
//
// Conexiones: SDA GPIO8, SCL GPIO9, con 4,7 k a 3V3. Orden por el monitor: sigue (después de revisar)
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHARGER = 0x6B;
const int DANGER_MV = 4250, FULL_MV = 4200;

bool stopped = false;                            // una celda se pasó: solo una persona la reanuda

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

// La carga se corta en el propio cargador: REG06, bit 3. Escribe y vuelve a leer.
bool chargeOn(bool on) {
  uint8_t r;
  if (!readBytes(CHARGER, 0x06, &r, 1) || !write8(CHARGER, 0x06, on ? r | 0x08 : r & ~0x08)) return false;
  return readBytes(CHARGER, 0x06, &r, 1) && bool(r & 0x08) == on;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  uint8_t cb = 0, en = 0x08;
  // El chip no se reinicia con el ESP32: si la carga ya estaba cortada, sigue cortada.
  if (readBytes(CHARGER, 0x06, &en, 1)) stopped = !(en & 0x08);
  bool ok = write8(CHARGER, 0x05, 0x8D);         // sin perro guardián; termina sola; temporizador
  ok &= write8(CHARGER, 0x00, 0xA0);             // 4,20 V por celda
  ok &= write8(CHARGER, 0x01, 0x54);             // 1,0 A
  ok &= write8(CHARGER, 0x15, 0x80);             // ADC sin parar
  ok &= readBytes(CHARGER, 0x2A, &cb, 1);
  ok &= write8(CHARGER, 0x2A, cb | 0x40);        // balance automático
  Serial.println(ok ? "\ncargador: listo" : "\ncargador: no contesta");
}

void loop() {
  const int pack = read16(0x1D), top = read16(0x1F), bottom = read16(0x26), highest = max(top, bottom);
  if (!pack) return delay(200);                  // el chip todavía no midió, o no contesta
  if (highest > DANGER_MV) stopped = true;
  if (Serial.available()) {
    if (!Serial.readStringUntil('\n').startsWith("sigue") || !stopped) {
    } else if (highest > FULL_MV) Serial.println("no: una celda sigue sobre 4,20 V");
    else if (chargeOn(true)) {
      stopped = false;
      Serial.println("carga reanudada");
    }
  }
  uint8_t cb = 0;
  readBytes(CHARGER, 0x2A, &cb, 1);              // bit 5: está balanceando
  Serial.printf("pack %d mV = %d + %d, diferencia %d mV%s\n", pack, top, bottom, abs(top - bottom),
                !(cb & 0x20) ? "" : top > bottom ? ", baja la de arriba" : ", baja la de abajo");
  if (stopped) {                                 // en cada vuelta: si el chip perdió la orden, la recibe de nuevo
    const bool off = chargeOn(false);
    if (highest > DANGER_MV) Serial.printf("PELIGRO: la celda de %s esta en %d mV\n", top > bottom ? "arriba" : "abajo", highest);
    Serial.println(off ? "carga detenida: revisa el pack y escribe sigue" : "el cargador no obedece: desconecta el USB");
  }
  delay(2000);
}
