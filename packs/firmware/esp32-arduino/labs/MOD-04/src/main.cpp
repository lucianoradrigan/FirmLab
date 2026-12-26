// MOD-04: la prueba de una placa recién armada. Va de lo que sostiene a lo demás hacia arriba: memoria,
// bus en reposo, cada chip y una medida creíble. Se detiene en la primera que falla: ahí se busca.
//
// Conexiones: las de tu nodo: BME688 (0x76) y BMI270 (0x68) en SDA GPIO8 y SCL GPIO9.
#include <Arduino.h>
#include <Wire.h>

const uint8_t SDA_PIN = 8, SCL_PIN = 9;

int readReg(uint8_t address, uint8_t reg) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(address, (uint8_t)1) != 1) return -1;
  return Wire.read();
}

bool memory() { return ESP.getFlashChipSize() >= 4u << 20; }
bool environment() { return readReg(0x76, 0xD0) == 0x61; }
bool motion() { return readReg(0x68, 0x00) == 0x24; }
// 200 lecturas seguidas sin un fallo: un bus con flancos lentos pasa una y pierde alguna.
bool steady() {
  for (int i = 0; i < 200; i++)
    if (readReg(0x76, 0xD0) != 0x61) return false;
  return true;
}

struct Test { const char *name; bool (*run)(); const char *look; };
const Test TESTS[] = {
  {"flash", memory, "el modulo o su variante"},
  {"BME688", environment, "su alimentacion, SDA, SCL y SDO"},
  {"BMI270", motion, "su alimentacion, CSB y SDO"},
  {"bus firme", steady, "las resistencias de SDA y SCL"},
};

void setup() {
  Serial.begin(115200);
  Wire.begin(SDA_PIN, SCL_PIN, 400000);
  delay(50);
  Serial.println("\nprueba de la placa");
  for (const Test &t : TESTS) {
    const bool ok = t.run();
    Serial.printf("%s: %s\n", t.name, ok ? "ok" : "FALLA");
    if (!ok) {
      Serial.printf("revisa %s\n", t.look);
      return;
    }
  }
  Serial.println("placa APROBADA");
}

void loop() { delay(1000); }
