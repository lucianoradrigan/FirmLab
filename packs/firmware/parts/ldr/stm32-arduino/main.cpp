// LDR en un divisor con la NUCLEO-G474RE: la LDR del 3V3 a A0 y 10 kΩ de A0 a GND (nunca del 5 V:
// A0 no tolera 5 V). STM32duino lee 12 bits si se pide: 0..4095 para 0..3,3 V.
#include <Arduino.h>

const uint32_t LDR_PIN = A0;
const int DARK_BELOW = 1200;   // ajusta el umbral con tu LDR

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  Serial.println("luz con una LDR");
}

void loop() {
  const int raw = analogRead(LDR_PIN);
  const long mv = raw * 3300L / 4095;
  Serial.print("luz: ");
  Serial.print(raw);
  Serial.print(" (");
  Serial.print(mv);
  Serial.print(" mV) ");
  Serial.println(raw < DARK_BELOW ? "oscuro" : "claro");
  delay(300);
}
