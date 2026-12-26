// Sensor de fuerza FSR en la ESP32-S3-DevKitC-1: OUT GPIO1. El FSR a la alimentación y 10 kohm a GND.
#include <Arduino.h>

const uint8_t OUT = 1;
const float VCC = 3.3, R_FIXED = 10000;

void setup() {
  Serial.begin(115200);
  analogSetPinAttenuation(OUT, ADC_11db);
  Serial.println("fsr: listo");
}

void loop() {
  const float volts = analogReadMilliVolts(OUT) / 1000.0;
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
