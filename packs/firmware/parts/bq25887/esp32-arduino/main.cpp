// BQ25887 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Mira cada celda, no solo la suma, y activa el balance.
// Con una celda sobre 4,25 V corta la carga (REG06, bit 3) y no la reanuda solo: la orden «sigue», tras revisar.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = 0x6B;

bool write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

int read8(uint8_t reg) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, (uint8_t)1) != 1) return -1;
  return Wire.read();
}

long read16(uint8_t reg) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, (uint8_t)2) != 2) return -1;
  const long high = Wire.read();
  return high << 8 | Wire.read();
}

bool stopped = false;

// Solo escribe si pudo leer: una lectura perdida no toca los otros bits del registro.
bool charge(bool on) {
  const int r = read8(0x06);
  return r >= 0 && write8(0x06, on ? r | 0x08 : r & ~0x08);
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  stopped = (read8(0x06) & 0x08) == 0;       // un reinicio de la placa no olvida el corte
  bool ok = write8(0x05, 0x8D);              // sin perro guardián; termina sola; temporizador
  ok &= write8(0x00, (4200 - 3400) / 5);     // 4,20 V por celda
  ok &= write8(0x01, 0x40 | 1000 / 50);      // 1,0 A
  ok &= write8(0x15, 0x80);                  // mide sin parar
  ok &= write8(0x2A, 0xC0);                  // balance automático
  Serial.println(ok ? "bq25887: listo" : "error: el BQ25887 no contesta");
}

void loop() {
  static const char *const STAGE[] = {"sin cargar", "goteo", "precarga", "corriente", "tension", "final", "completa", "?"};
  const int status = read8(0x0B), balance = read8(0x2A);
  const long top = read16(0x1F), bottom = read16(0x26);   // en mV
  if (status < 0 || balance < 0 || top < 0 || bottom < 0) {
    Serial.println("error: el BQ25887 no contesta");
  } else {
    Serial.print(STAGE[status & 7]);
    Serial.print(": ");
    Serial.print(top);
    Serial.print(" + ");
    Serial.print(bottom);
    Serial.print(" mV, diferencia ");
    Serial.print(labs(top - bottom));
    if (balance & 0x20) Serial.print(top > bottom ? ", baja la de arriba" : ", baja la de abajo");
    if (max(top, bottom) > 4250) {
      stopped = true;
      Serial.print(", PELIGRO: una celda sobre 4,25 V");
    } else if (Serial.read() == 's' && stopped && max(top, bottom) <= 4200) {
      stopped = !charge(true);
    }
    if (stopped) Serial.print(charge(false) ? ", carga detenida: revisa y escribe sigue" : ", no obedece: desconecta el USB");
    Serial.println();
  }
  delay(1000);
}
