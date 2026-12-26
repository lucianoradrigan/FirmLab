// Termistor NTC de 10 kohm en la Arduino Uno R3: OUT A0. 10 kohm a la alimentación y el NTC a GND.
#include <Arduino.h>
#include <math.h>

const uint8_t OUT = A0;
const float R_FIXED = 10000, R25 = 10000, BETA = 3977;     // B25/85 de su hoja de datos

void setup() {
  Serial.begin(115200);
  Serial.println("ntc: listo");
}

void loop() {
  float ratio = 0;                          // parte de la alimentación que cae en el NTC
  for (uint8_t i = 0; i < 16; i++) ratio += analogRead(OUT) / 1023.0 / 16;
  if (ratio < 0.01) Serial.println("error: NTC en corto");
  else if (ratio > 0.99) Serial.println("error: NTC suelto");
  else {
    const float ohms = R_FIXED * ratio / (1 - ratio);
    const float kelvin = 1 / (1 / 298.15 + log(ohms / R25) / BETA);
    Serial.print("resistencia: ");
    Serial.print(ohms, 0);
    Serial.print(" ohm temperatura: ");
    Serial.println(kelvin - 273.15, 1);
  }
  delay(500);
}
