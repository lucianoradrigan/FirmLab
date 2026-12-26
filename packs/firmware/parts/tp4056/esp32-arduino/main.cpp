// TP4056 en la ESP32-S3-DevKitC-1: CHRG GPIO4, STDBY GPIO5. Dos luces, dos pines.
#include <Arduino.h>

const uint8_t CHRG = 4, STDBY = 5;   // salidas de drenador abierto: tiran a bajo o sueltan

void setup() {
  Serial.begin(115200);
  pinMode(CHRG, INPUT_PULLUP);
  pinMode(STDBY, INPUT_PULLUP);
  Serial.println("tp4056: listo");
  delay(100);   // el cargador también está arrancando
}

void loop() {
  static const char *before = "";
  const bool a = digitalRead(CHRG) == LOW, b = digitalRead(STDBY) == LOW;
  const char *now = a && b ? "sin celda" : a ? "cargando" : b ? "completa" : "sin entrada, o temperatura fuera de rango";
  if (now != before) Serial.println(now);   // solo cuando cambia
  before = now;
  delay(50);
}
