// Explorador I2C para el Uno: habla con cualquier chip del bus desde el monitor, a 115200.
//   s            busca quien contesta
//   r 2A 02 2    lee 2 bytes desde el registro 02 del chip 2A
//   w 2A 01 05   escribe 05 en el registro 01 del chip 2A
// Todo va en hexadecimal, menos la cantidad de bytes.
#include <Arduino.h>
#include <Wire.h>

char line[40];
uint8_t length = 0;

void printHex(uint8_t v) {
  if (v < 16) Serial.print('0');
  Serial.print(v, HEX);
}

void scan() {
  uint8_t found = 0;
  for (uint8_t a = 0x08; a <= 0x77; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() != 0) continue;
    Serial.print("contesta 0x");
    printHex(a);
    Serial.println();
    found++;
  }
  if (!found) Serial.println("error: nadie contesta");
}

void readRegisters(uint8_t chip, uint8_t reg, uint8_t count) {
  Wire.beginTransmission(chip);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(chip, count) != count) {
    Serial.println("error: el chip no contesta");
    return;
  }
  printHex(reg);
  Serial.print(':');
  while (Wire.available()) {
    Serial.print(' ');
    printHex(Wire.read());
  }
  Serial.println();
}

void writeRegister(uint8_t chip, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(chip);
  Wire.write(reg);
  Wire.write(value);
  Serial.println(Wire.endTransmission() == 0 ? "escrito" : "error: el chip no contesta");
}

void obey() {
  char *p = line + 1;
  const long chip = strtol(p, &p, 16), reg = strtol(p, &p, 16);
  char *last = p;
  if (line[0] == 's') return scan();
  if (chip < 0x08 || chip > 0x77 || reg < 0 || reg > 0xFF) {
    Serial.println("error: escribe s, r 2A 02 2 o w 2A 01 05");
    return;
  }
  if (line[0] == 'r') {
    const long n = strtol(p, &last, 10);
    readRegisters(chip, reg, last == p ? 1 : constrain(n, 1, 32));
  } else if (line[0] == 'w') {
    const long v = strtol(p, &last, 16);
    if (last == p || v < 0 || v > 0xFF) Serial.println("error: falta el valor, de 00 a FF");
    else writeRegister(chip, reg, v);
  } else Serial.println("error: escribe s, r 2A 02 2 o w 2A 01 05");
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Serial.println("explorador: s, r 2A 02 2 o w 2A 01 05");
  scan();
}

void loop() {
  if (!Serial.available()) return;
  const char c = Serial.read();
  if (c == '\r') return;
  if (c != '\n') {
    if (length < sizeof line - 1) line[length++] = c;
    return;
  }
  line[length] = 0;
  if (length) obey();
  length = 0;
}
