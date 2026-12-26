// STUSB4500 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Pide 9 V y 2 A al cargador USB-C, y muestra lo acordado.
// Los perfiles van en RAM: se pierden al sacar el cable. La memoria del chip no se toca.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = 0x28;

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

bool write32(uint8_t reg, uint32_t value) {
  bool ok = true;
  for (uint8_t i = 0; i < 4; i++) ok &= write8(reg + i, value >> (8 * i));   // el byte bajo primero
  return ok;
}

uint32_t read32(uint8_t reg) {
  uint32_t value = 0;
  for (uint8_t i = 0; i < 4; i++) value |= (uint32_t)(read8(reg + i) & 0xFF) << (8 * i);
  return value;
}

// Un perfil fijo: voltios en pasos de 50 mV, corriente en pasos de 10 mA.
uint32_t profile(uint32_t mv, uint32_t ma) { return mv / 50 << 10 | ma / 10; }

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  bool ok = write32(0x89, profile(9000, 2000));   // perfil 2
  ok &= write8(0x70, 2);                          // usa solo los perfiles 1 y 2
  ok &= write8(0x51, 0x0D);                       // el mensaje: volver a negociar...
  ok &= write8(0x1A, 0x26);                       // ...y enviarlo
  Serial.println(ok ? "stusb4500: 9 V pedidos" : "error: el STUSB4500 no contesta");
  delay(500);
}

void loop() {
  const uint32_t agreed = read32(0x91);
  if (agreed == 0 || agreed == 0xFFFFFFFF) {
    Serial.println("sin acuerdo: el cable da 5 V, o no hay cargador");
  } else {
    // Dice qué oferta de la lista del cargador tomó, y con cuánta corriente.
    Serial.print("oferta ");
    Serial.print((int)(agreed >> 28 & 7));
    Serial.print(" del cargador, hasta ");
    Serial.print((int)(agreed & 0x3FF) * 10);
    Serial.println(" mA");
  }
  delay(1000);
}
