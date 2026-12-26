// PCA9685 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Dos servos en los canales 0 y 1, en espejo.
// Los servos van con SU fuente en la bornera V+; GND común.
#include <Arduino.h>
#include <Wire.h>

const uint8_t PCA = 0x40, MODE1 = 0x00, LED0 = 0x06, PRE_SCALE = 0xFE;
const float CLOCK = 25e6;

void write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(PCA);
  Wire.write(reg);
  Wire.write(value);
  if (Wire.endTransmission() != 0) Serial.println("error: el PCA9685 no contesta");
}

float hz = 50;

void setRate(float want) {
  const uint8_t scale = lround(CLOCK / (4096 * want)) - 1;
  write8(MODE1, 0x10);                  // dormido: solo así acepta la frecuencia
  write8(PRE_SCALE, scale);
  write8(MODE1, 0x20);                  // despierto, y los registros avanzan solos (AI)
  delay(1);                             // el oscilador necesita 500 us
  hz = CLOCK / (4096.0 * (scale + 1));  // la que resultó de verdad
}

void pulse(uint8_t channel, int us) {
  const int counts = lround(us * hz * 4096 / 1e6);
  Wire.beginTransmission(PCA);
  Wire.write(LED0 + 4 * channel);
  Wire.write(0);                        // sube en la cuenta 0
  Wire.write(0);
  Wire.write(counts & 0xFF);            // baja en esta
  Wire.write(counts >> 8);
  Wire.endTransmission();
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  setRate(50);
  Serial.print("frecuencia: ");
  Serial.println(hz, 2);
}

void loop() {
  const int steps[] = {1000, 1500, 2000, 1500};
  for (int us : steps) {
    pulse(0, us);
    pulse(1, 3000 - us);
    Serial.print("canal 0: ");
    Serial.print(us);
    Serial.println(" us");
    delay(700);
  }
}
