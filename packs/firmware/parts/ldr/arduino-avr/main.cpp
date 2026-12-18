// LDR en un divisor: la LDR del 5 V a A0 y 10 kΩ de A0 a GND. Más luz, menos resistencia, más
// voltaje. analogRead() da 0..1023 para 0..5 V. La curva de la LDR es aproximada (precisión baja):
// el programa compara contra un umbral en vez de calcular lux exactos.
#include <Arduino.h>

const uint8_t LDR_PIN = A0;
const int DARK_BELOW = 300;   // ajusta el umbral con tu LDR

void setup() {
  Serial.begin(115200);
  Serial.println(F("luz con una LDR"));
}

void loop() {
  const int raw = analogRead(LDR_PIN);
  const long mv = raw * 5000L / 1023;
  Serial.print(F("luz: "));
  Serial.print(raw);
  Serial.print(F(" ("));
  Serial.print(mv);
  Serial.print(F(" mV) "));
  Serial.println(raw < DARK_BELOW ? F("oscuro") : F("claro"));
  delay(300);
}
