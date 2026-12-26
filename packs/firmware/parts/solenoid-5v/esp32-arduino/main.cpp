// Solenoide de 5 V con su MOSFET en la ESP32-S3-DevKitC-1: IN GPIO4. Va en VM con su propia fuente de 5 V; GND común.
#include <Arduino.h>

const uint8_t IN = 4;
const unsigned long ON_MS = 1000, REST = 3;    // 1 s encendido como máximo, y el triple de descanso
unsigned long readyAt = 0;

// Un golpe de `ms`. false: todavía descansa.
bool hit(unsigned long ms) {
  if ((long)(millis() - readyAt) < 0) return false;
  ms = min(ms, ON_MS);
  digitalWrite(IN, HIGH);
  delay(ms);
  digitalWrite(IN, LOW);
  readyAt = millis() + REST * ms;
  return true;
}

void setup() {
  digitalWrite(IN, LOW);                       // apagado antes de ser salida
  pinMode(IN, OUTPUT);
  Serial.begin(115200);
  Serial.println("solenoide: listo");
}

void loop() {
  Serial.println(hit(200) ? "golpe" : "descansa");
  delay(400);
}
