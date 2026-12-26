// MOD-03: el sensor ya no viene en un módulo: es un chip en tu placa. Antes de leer nada, este programa
// pregunta a cada uno quién es. Con SDO a GND el BME688 está en 0x76 y el BMI270 en 0x68; a 3V3, en 0x77 y 0x69.
//
// Conexiones: SDA GPIO8 y SCL GPIO9, con 4,7 k a 3V3 cada una; 0,1 uF junto a cada pin de alimentación;
//   CSB a 3V3 en los dos, para que hablen I2C.
#include <Arduino.h>
#include <Wire.h>

struct Chip { const char *name; uint8_t address, reg, id; };
const Chip CHIPS[] = {{"BME688", 0x76, 0xD0, 0x61}, {"BMI270", 0x68, 0x00, 0x24}};

int readReg(uint8_t address, uint8_t reg) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(address, (uint8_t)1) != 1) return -1;
  return Wire.read();
}

void setup() {
  Serial.begin(115200);
  // Con el bus en reposo, las dos líneas deben estar en alto: lo hacen las resistencias.
  pinMode(8, INPUT);
  pinMode(9, INPUT);
  Serial.printf("\nen reposo: SDA=%d SCL=%d\n", digitalRead(8), digitalRead(9));
  Wire.begin(8, 9, 100000);
}

void loop() {
  int good = 0;
  for (const Chip &c : CHIPS) {
    const int id = readReg(c.address, c.reg);
    if (id < 0) Serial.printf("%s 0x%02X: no contesta\n", c.name, c.address);
    else Serial.printf("%s 0x%02X: ID 0x%02X %s\n", c.name, c.address, id, id == c.id ? "correcto" : "NO es el esperado");
    good += id == c.id;
  }
  Serial.printf("chips correctos: %d de 2\n", good);
  delay(2000);
}
