// BQ24074 en la ESP32-S3-DevKitC-1: CHG GPIO4, PGOOD GPIO5. PGOOD dice si hay entrada; CHG, si carga.
#include <Arduino.h>

const uint8_t CHG = 4, PGOOD = 5;   // salidas de drenador abierto: tiran a bajo o sueltan

void setup() {
  Serial.begin(115200);
  pinMode(CHG, INPUT_PULLUP);
  pinMode(PGOOD, INPUT_PULLUP);
  Serial.println("bq24074: listo");
  delay(100);   // el cargador también está arrancando
}

void loop() {
  static const char *before = "";
  const bool a = digitalRead(CHG) == LOW, b = digitalRead(PGOOD) == LOW;
  const char *now = !b ? "sin entrada: el equipo vive de la celda" : a ? "cargando" : "completa";
  if (now != before) Serial.println(now);   // solo cuando cambia
  before = now;
  delay(50);
}
