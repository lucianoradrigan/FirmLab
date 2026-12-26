// Adafruit BME280: temperatura, humedad y presión, por I2C (0x76).
#include <Adafruit_BME280.h>
#include <Arduino.h>

Adafruit_BME280 bme;

void setup() {
  Serial.begin(115200);
  if (!bme.begin(0x76)) Serial.println("error: el BME280 no contesta");
}

void loop() {
  delay(500);
  Serial.print(bme.readTemperature(), 1);
  Serial.print(' ');
  Serial.print(bme.readHumidity(), 0);
  Serial.print(' ');
  Serial.println(bme.readPressure() / 100, 0);
}
