// ArduinoJson y Bounce2: cuenta las veces que se aprieta un botón en D2 y lo dice en JSON.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <Bounce2.h>

Bounce button;
int count = 0;

void setup() {
  Serial.begin(115200);
  button.attach(2, INPUT_PULLUP);
  button.interval(10);
}

void loop() {
  button.update();
  if (!button.fell()) return;
  JsonDocument doc;
  doc["boton"] = 2;
  doc["veces"] = ++count;
  serializeJson(doc, Serial);
  Serial.println();
}
