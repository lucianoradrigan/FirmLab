// Sensor de fuerza FSR en la Arduino Uno R3: OUT A0. El FSR a la alimentación y 10 kohm a GND.
#include <Arduino.h>

const uint8_t OUT = A0;
const float VCC = 5.0, R_FIXED = 10000;

void setup() {
  Serial.begin(115200);
  Serial.println("fsr: listo");
}

void loop() {
  const float volts = analogRead(OUT) * 5.0 / 1023;
  if (volts < 0.05) Serial.println("nadie aprieta");
  else {
    const float ohms = R_FIXED * (VCC - volts) / volts;
    // La curva típica de su guía: 1250 ohm con 1 kg. Es una estimación, no una balanza.
    const float grams = 1000 * pow(1250 / max(ohms, 1.0f), 1 / 0.72);
    Serial.print("resistencia: ");
    Serial.print(ohms, 0);
    Serial.print(" ohm fuerza: unos ");
    Serial.print(grams, 0);
    Serial.println(" g");
  }
  delay(300);
}
