// POT-08: carga por Qi. El BQ51013B baja su /CHG cuando recibe energía de la base; el MCP73831 baja STAT
// mientras carga. Si se corta muchas veces está corrido, hay un metal en medio o se calienta.
//
// Conexiones: QI_ON (/CHG del receptor) GPIO4, STAT GPIO5.
#include <Arduino.h>

const uint8_t QI_ON = 4, STAT = 5;

void setup() {
  Serial.begin(115200);
  pinMode(QI_ON, INPUT_PULLUP);                  // drenador abierto: necesita quien lo suba
  pinMode(STAT, INPUT_PULLUP);
}

void loop() {
  static bool was = false;
  static unsigned long since = 0, told = 0;
  static int losses = 0;
  const bool on = digitalRead(QI_ON) == LOW;
  if (on != was) {
    delay(200);                                  // al apoyarlo, la bobina se conecta y se corta
    if ((digitalRead(QI_ON) == LOW) != on) return;
    was = on;
    since = millis();
    if (!on) losses++;
    Serial.println(on ? "qi: recibe energia" : "qi: sin energia");
    if (losses >= 3) Serial.println("qi: revisa la posicion y que no haya metal");
  }
  if (millis() - told >= 2000) {
    told = millis();
    if (on) Serial.printf("qi: %lu s, %s\n", (millis() - since) / 1000, digitalRead(STAT) == LOW ? "cargando" : "completa");
    else Serial.println("qi: esperando");
  }
  delay(20);
}
