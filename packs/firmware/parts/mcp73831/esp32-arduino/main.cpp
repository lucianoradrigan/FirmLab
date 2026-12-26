// MCP73831 en la ESP32-S3-DevKitC-1: STAT GPIO4. Dice cuándo empieza y cuándo termina la carga.
// STAT queda en bajo mientras carga. En alto: completa, o no hay celda.
// En una placa de 3,3 V, STAT va por un divisor (su alto es de 5 V) y se quita el pull-up.
#include <Arduino.h>

const uint8_t STAT = 4;

void setup() {
  Serial.begin(115200);
#if defined(__AVR__)
  pinMode(STAT, INPUT_PULLUP);
#else
  pinMode(STAT, INPUT);
#endif
  Serial.println("mcp73831: listo");
  delay(100);                           // el cargador también está arrancando
}

void loop() {
  static int before = -1;
  static unsigned long since = 0;
  const int now = digitalRead(STAT);
  if (now != before) {                  // solo cuando cambia
    Serial.print(now == LOW ? "cargando" : "completa, o sin celda");
    if (before == LOW) {
      Serial.print(" tras ");
      Serial.print((millis() - since) / 1000);
      Serial.print(" s");
    }
    Serial.println();
    before = now;
    since = millis();
  }
  delay(50);
}
