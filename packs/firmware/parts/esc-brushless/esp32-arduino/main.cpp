// ESC y motor brushless en la ESP32-S3-DevKitC-1: SIGNAL GPIO18. SIN HÉLICE sobre la mesa.
// El ESC va a su batería; GND común. El cable rojo del ESC (su BEC de 5 V) no se une al 5 V de la placa.
#include <Arduino.h>

const uint8_t SIGNAL = 18;

void pulseFor(int us, unsigned long ms) {      // un pulso cada 20 ms, a mano: igual en todas las placas
  const unsigned long start = millis();
  while (millis() - start < ms) {
    digitalWrite(SIGNAL, HIGH);
    delayMicroseconds(us);
    digitalWrite(SIGNAL, LOW);
    delay(18);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(SIGNAL, OUTPUT);
  Serial.println("esc: al minimo, para que se arme");
  pulseFor(1000, 3000);
  Serial.println("esc: armado");
}

void loop() {
  const int steps[] = {1100, 1200, 1300, 1000};
  for (int us : steps) {
    Serial.print("pulso: ");
    Serial.println(us);
    pulseFor(us, 1500);
  }
}
