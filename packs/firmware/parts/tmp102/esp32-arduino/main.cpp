// TMP102 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9, dirección 0x48. Pieza de 3,3 V: en el Uno, módulo con adaptador.
#include <Arduino.h>
#include <Wire.h>

const uint8_t TMP102 = 0x48;

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println("tmp102: listo");
}

void loop() {
  Wire.beginTransmission(TMP102);
  Wire.write(0x00);                              // el registro de temperatura
  if (Wire.endTransmission(false) == 0 && Wire.requestFrom(TMP102, (uint8_t)2) == 2) {
    const uint8_t high = Wire.read(), low = Wire.read();
    const int16_t raw = (int16_t)(high << 8 | low) >> 4;   // 12 bits con signo
    Serial.print("temperatura: ");
    Serial.println(raw * 0.0625, 2);
  } else Serial.println("error: el TMP102 no contesta");
  delay(500);
}
