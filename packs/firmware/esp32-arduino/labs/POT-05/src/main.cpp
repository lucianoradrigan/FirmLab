// POT-05: cargar rápido sin pasarse. El STUSB4500 (0x28) pide 9 V al cargador de pared y el BQ25895
// (0x6A) carga. El límite lo pone la hoja de la celda (NCR18650B: 1,625 A; 0,81 A bajo 10 C).
// Solo, el BQ25895 cargaría a 2,048 A: por eso nace apagado y el programa lo permite después de comprobar.
//
// Conexiones: SDA GPIO8, SCL GPIO9, con 4,7 k a 3V3. CHG_ON en GPIO4: en alto, un transistor baja /CE.
#include <Arduino.h>
#include <Ticker.h>
#include <Wire.h>

const uint8_t PD = 0x28, CHARGER = 0x6A, CHG_ON = 4;
const int CELL_MAX_MA = 1625;                    // NCR18650B; bajo 10 C, 812
const int CELL_MA = 1536, CELL_COOL_MA = 704;    // el chip puede dar 5 % más, o 10 % con poca: no lo pasan
const uint8_t VOLTS = (4192 - 3840) / 16 << 2 | 0x02;   // REG06: 4,192 V
const uint8_t TIMERS = 0x8D;                     // REG07: sin su perro guardián, que vuelve a 2,048 A; 12 h

bool pd = false, charging = false, over = false;
int misses = 0;
Ticker dog;
volatile unsigned long alive = 0;                // cuándo pasó loop() por última vez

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

// Vigía: si loop() se cuelga 5 s, apaga la carga y reinicia. Al reiniciar, una resistencia mantiene CHG_ON en bajo.
void watch() {
  if (millis() - alive < 5000) return;
  digitalWrite(CHG_ON, LOW);
  ESP.restart();
}

// Escribe un límite y lo vuelve a leer: solo vale si quedó.
bool put(uint8_t reg, uint8_t value) {
  uint8_t back;
  return write8(CHARGER, reg, value) && readBytes(CHARGER, reg, &back, 1) && back == value;
}
bool setCurrent(int ma) { return put(0x04, ma / 64); }   // REG04: pasos de 64 mA

void stopCharge(const char *why) {
  digitalWrite(CHG_ON, LOW);                     // /CE vuelve a subir: no depende del bus
  if (charging) Serial.printf("carga apagada: %s\n", why);
  charging = false;
}

// Primero los límites, después el permiso. Si uno solo no quedó, la carga sigue apagada.
void startCharge() {
  // Sin este pedido puede llegar otra tensión.
  if (!pd && (pd = ask9V())) Serial.println("pd: 9 V pedidos");
  charging = pd && write8(CHARGER, 0x00, 0x40 | (2000 - 100) / 50)     // hasta 2 A del cargador de pared
             && write8(CHARGER, 0x02, 0x70)                      // mide cada segundo
             && put(0x07, TIMERS) && put(0x06, VOLTS) && setCurrent(CELL_COOL_MA);   // empieza suave
  digitalWrite(CHG_ON, charging);
  Serial.println(charging ? "cargador: limites comprobados, carga permitida" : "cargador: no contesta, carga apagada");
}

// Lo que dice el chip (REG0B a REG12), o falso. Tres lecturas malas seguidas, o límites cambiados, apagan.
bool readCharger(uint8_t *r) {
  uint8_t set[4];                                // REG04 a REG07
  if (!readBytes(CHARGER, 0x04, set, 4) || !readBytes(CHARGER, 0x0B, r, 8)) {
    if (++misses >= 3) stopCharge("tres lecturas sin respuesta");
    return false;
  }
  misses = 0;
  if ((set[0] != CELL_MA / 64 && set[0] != CELL_COOL_MA / 64) || set[2] != VOLTS || set[3] != TIMERS)
    stopCharge("el chip cambio sus limites");
  return true;
}

void setup() {
  Serial.begin(115200);
  pinMode(CHG_ON, OUTPUT);                       // nace en bajo: sin carga
  dog.attach(1, watch);
  Wire.begin(8, 9);
  pd = ask9V();
  Serial.println(pd ? "\npd: 9 V pedidos" : "\npd: no contesta");
}

void loop() {
  alive = millis();
  static const char *STAGE[] = {"en espera", "precarga", "carga rapida", "completa"};
  uint8_t r[8];
  if (!charging && !over) startCharge();
  const bool fresh = readCharger(r);
  if (fresh && charging && r[3] & 0x7F) {        // en cero: todavía no midió
    const int ma = (r[7] & 0x7F) * 50;
    const float ts = 21 + (r[5] & 0x7F) * 0.465; // REG10: % de REGN; con un 103AT, 25 C es cerca del 58 %
    const bool cool = ts > 68.0;                 // bajo unos 10 C
    Serial.printf("%s: celda %.2f V, %d mA, TS %.0f %%%s\n", STAGE[r[0] >> 3 & 3],
                  2.304 + (r[3] & 0x7F) * 0.020, ma, ts, cool ? " (fria)" : "");
    over = ma > CELL_MAX_MA + 50;                // el chip mide de a 50 mA
    if (over) stopCharge("pasa el limite de la celda; revisa y reinicia");
    else if (!setCurrent(cool ? CELL_COOL_MA : CELL_MA)) stopCharge("una escritura fallo");   // el chip no lo hace solo
  }
  delay(misses && charging ? 200 : 2000);
}
