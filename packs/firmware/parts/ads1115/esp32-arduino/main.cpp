// ADS1115 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Lee A0 y A1 por turnos, en el rango de 4,096 V.
#include <Arduino.h>
#include <Wire.h>

const uint8_t ADS1115 = 0x48, CONVERSION = 0, CONFIG = 1;
const float VOLTS_PER_COUNT = 4.096 / 32768;

int32_t read16(uint8_t reg) {
  Wire.beginTransmission(ADS1115);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(ADS1115, (uint8_t)2) != 2) return -1;
  const uint8_t high = Wire.read();
  return (uint32_t)high << 8 | Wire.read();
}

// Una conversión de la entrada `input` contra GND, a 128 muestras por segundo.
bool measure(uint8_t input, int16_t &count) {
  const uint16_t config = 0x8000 | (uint16_t)(4 + input) << 12 | 1 << 9 | 1 << 8 | 4 << 5 | 3;
  Wire.beginTransmission(ADS1115);
  Wire.write(CONFIG);
  Wire.write(config >> 8);
  Wire.write(config & 0xFF);
  if (Wire.endTransmission() != 0) return false;
  for (uint8_t i = 0; i < 20; i++) {
    delay(1);
    const int32_t now = read16(CONFIG);
    if (now >= 0 && now & 0x8000) {               // terminó
      count = (int16_t)read16(CONVERSION);
      return true;
    }
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  Serial.println("ads1115: listo");
}

void loop() {
  for (uint8_t input = 0; input < 2; input++) {
    int16_t count;
    if (!measure(input, count)) Serial.println("error: el ADS1115 no contesta");
    else {
      Serial.print("A");
      Serial.print(input);
      Serial.print(": ");
      Serial.print(count * VOLTS_PER_COUNT, 4);
      Serial.println(count == 32767 ? " V (fuera de rango)" : " V");
    }
  }
  delay(500);
}
