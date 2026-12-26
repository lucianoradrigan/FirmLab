// DHT sensor library: el DHT22 en D2.
#include <Arduino.h>
#include <DHT.h>

DHT dht(2, DHT22);

void setup() {
  Serial.begin(115200);
  dht.begin();
}

void loop() {
  delay(2100);
  const float t = dht.readTemperature(), h = dht.readHumidity();
  if (isnan(t) || isnan(h)) Serial.println("error: sin lectura");
  else {
    Serial.print(t, 1);
    Serial.print(' ');
    Serial.println(h, 1);
  }
}
