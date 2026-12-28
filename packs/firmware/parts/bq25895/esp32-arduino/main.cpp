// BQ25895 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Carga con el límite de la celda, no con el del cargador.
// La carga queda en 768 mA siempre: es menos de lo que la NCR18650B acepta con frío (0,81 A) y con calor (1,625 A).
// ANTES DEL PROGRAMA EL CHIP CARGA SOLO, A 2,048 A, y este ejemplo no maneja su pin /CE. Por eso la celda se conecta
// después de leer «cargador: listo», y otra vez en ese orden si el chip se queda sin entrada y sin celda.
// Solo con USB de 5 V: para 9 V se usa el circuito de carga rápida, que sí maneja /CE.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = 0x6A;
const uint8_t CHARGE = 0x03, OFF = 0x0A, ON = 0x1A;
// Registro y valor. Sin el perro guardián del chip, estos límites siguen ahí aunque el programa se cuelgue.
const uint8_t LIMITS[][2] = {
  {0x07, 0x8D},                          // sin perro guardián; termina sola, con su temporizador de 12 h
  {0x04, 768 / 64},                      // corriente: 768 mA
  {0x06, (4192 - 3840) / 16 << 2 | 2},   // 4,192 V: nunca sobre 4,20
  {0x00, 0x40 | (500 - 100) / 50},       // 500 mA de entrada
  {0x02, 0x70},                          // mide cada segundo, y no le pide más tensión al cargador USB
};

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

bool limitsKept() {
  for (auto &l : LIMITS) if (read8(l[0]) != l[1]) return false;
  return true;
}

// Apaga la carga, escribe los límites, los vuelve a leer y solo entonces la permite.
bool startCharge() {
  if (!write8(CHARGE, OFF) || read8(CHARGE) != OFF) return false;
  for (auto &l : LIMITS) write8(l[0], l[1]);
  if (!limitsKept()) return false;
  if (write8(CHARGE, ON) && read8(CHARGE) == ON) return true;
  write8(CHARGE, OFF);
  return false;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println("todavia sin celda: espera el aviso para conectarla");
  Serial.println("solo USB de 5 V; para 9 V, el circuito de carga rapida");
}

void loop() {
  static const char *const STAGE[] = {"sin cargar", "precarga", "carga rapida", "completa"};
  static bool ready = false;
  if (ready && !limitsKept()) {                    // no contesta, o se reinició y olvidó sus límites
    ready = false;
    write8(CHARGE, OFF);
  }
  if (!ready) {
    ready = startCharge();
    Serial.println(ready ? "cargador: listo" : "error: el BQ25895 no guardo sus limites: desconecta la celda");
    delay(1100);                                   // su primera medición tarda 1 s
    return;
  }
  const int status = read8(0x0B), fault = read8(0x0C);
  if (status < 0 || fault < 0) {
    Serial.println("error: el BQ25895 no contesta");
  } else {
    Serial.print(STAGE[status >> 3 & 3]);
    Serial.print(": celda ");
    Serial.print(2.304 + (read8(0x0E) & 0x7F) * 0.020, 2);
    Serial.print(" V, ");
    Serial.print((read8(0x12) & 0x7F) * 50);
    Serial.print(" mA");
    const float ts = 21 + (read8(0x10) & 0x7F) * 0.465;   // termistor, en % de su referencia
    if (ts > 68) Serial.print(", fria");           // bajo unos 10 C: la corriente no cambia
    if (fault & 0x3F) {
      Serial.print(", falla 0x");
      Serial.print(fault & 0x3F, HEX);
    }
    Serial.println();
  }
  delay(1000);
}
