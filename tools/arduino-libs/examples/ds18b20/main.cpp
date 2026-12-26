// OneWire y DallasTemperature: el DS18B20 en D2.
#include <Arduino.h>
#include <DallasTemperature.h>
#include <OneWire.h>

OneWire wire(2);
DallasTemperature sensors(&wire);

void setup() {
  Serial.begin(115200);
  sensors.begin();
  Serial.print("sensores: ");
  Serial.println(sensors.getDeviceCount());
}

void loop() {
  sensors.requestTemperatures();
  Serial.println(sensors.getTempCByIndex(0), 2);
  delay(200);
}
