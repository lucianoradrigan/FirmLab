// Final de carrera en la ESP32-S3-DevKitC-1: NC GPIO4 y COM a GND. En alto: llegó al tope, o el cable está cortado.
#include <Arduino.h>

const uint8_t NC_PIN = 4;

void setup() {
  Serial.begin(115200);
  pinMode(NC_PIN, INPUT_PULLUP);
  Serial.println("final de carrera: listo");
}

void loop() {
  static bool stopped = false;
  if (!stopped && digitalRead(NC_PIN) == HIGH) {      // al primer cambio, sin esperar el rebote
    stopped = true;
    Serial.println("ALTO: tope o cable cortado");
  } else if (stopped) {
    delay(20);                                        // para seguir, 20 ms seguidos en bajo
    if (digitalRead(NC_PIN) == LOW) {
      delay(20);
      if (digitalRead(NC_PIN) == LOW) {
        stopped = false;
        Serial.println("libre");
      }
    }
  }
}
