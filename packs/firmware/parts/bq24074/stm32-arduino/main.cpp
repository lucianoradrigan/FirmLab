// BQ24074 en la NUCLEO-G474RE: CHG D3, PGOOD D4. PGOOD dice si hay entrada; CHG, si carga.
#include <Arduino.h>

const uint8_t CHG = D3, PGOOD = D4;   // salidas de drenador abierto: tiran a bajo o sueltan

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
