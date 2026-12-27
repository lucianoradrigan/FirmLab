// MAX30102 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Pulso de un dedo quieto.
// NO es un equipo médico: no sirve para diagnosticar ni para vigilar a nadie.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = 0x57;
const uint8_t RATE = 50;                       // muestras por segundo que llegan al programa
const long FINGER = 50000;                     // con menos luz de vuelta, no hay dedo

bool writeReg(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}
bool readRegs(uint8_t reg, uint8_t *data, uint8_t n) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, n) != n) return false;
  for (uint8_t i = 0; i < n; i++) data[i] = Wire.read();
  return true;
}

float level = 0;                               // la luz de fondo, que cambia despacio
float wave = 0;                                // lo que queda: el latido
bool low = false;
uint16_t since = 0, gaps[4], beats = 0;        // en muestras: 20 ms cada una

// Una muestra infrarroja. El latido es la bajada; se cuenta al cruzar, con dos umbrales.
void sample(long ir) {
  if (ir < FINGER) {
    level = 0;
    beats = 0;
    return;
  }
  if (level == 0) {
    level = ir;
    wave = 0;
    since = 0;
  }
  level += (ir - level) / 64;
  wave += (ir - level - wave) / 3;
  since++;
  const float edge = level * 0.002;
  if (!low && wave < -edge && since > RATE * 3 / 10) {        // nunca dos latidos en 0,3 s
    low = true;
    if (beats > 0) gaps[(beats - 1) % 4] = since;
    beats++;
    since = 0;
  } else if (low && wave > 0) low = false;
  if (since > RATE * 2) beats = 0;                            // dos segundos sin latido: de nuevo
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  uint8_t id = 0;
  writeReg(0x09, 0x40);                        // reinicio
  delay(10);
  if (!readRegs(0xFF, &id, 1) || id != 0x15) Serial.println("error: el MAX30102 no contesta");
  writeReg(0x08, 0x50);                        // promedia 4 y, si se llena, sigue
  writeReg(0x0A, 0x2B);                        // 4096 nA, 200 por segundo, 18 bits
  writeReg(0x0C, 0x24);                        // rojo: 7,2 mA
  writeReg(0x0D, 0x24);                        // infrarrojo: 7,2 mA
  writeReg(0x04, 0);
  writeReg(0x05, 0);
  writeReg(0x06, 0);
  writeReg(0x09, 0x03);                        // rojo e infrarrojo
  Serial.println("max30102: listo. No es un equipo medico");
}

void loop() {
  static unsigned long shown = 0;
  static long ir = 0;
  uint8_t at[3], raw[6];
  if (readRegs(0x04, at, 3))
    for (uint8_t n = (at[0] - at[2]) & 31; n > 0 && readRegs(0x07, raw, 6); n--) {
      ir = (long)(raw[3] & 3) << 16 | (long)raw[4] << 8 | raw[5];
      sample(ir);
    }
  if (millis() - shown >= 1000) {
    shown = millis();
    if (ir < FINGER) Serial.println("pon el dedo, quieto");
    else if (beats < 5) Serial.println("midiendo...");
    else {
      const uint16_t four = gaps[0] + gaps[1] + gaps[2] + gaps[3];
      Serial.print("pulso: ");
      Serial.print((RATE * 60L * 4 + four / 2) / four);
      Serial.println(" por minuto");
    }
  }
  delay(40);
}
