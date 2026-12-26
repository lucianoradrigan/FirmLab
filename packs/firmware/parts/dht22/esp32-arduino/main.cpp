// DHT22 en la ESP32-S3-DevKitC-1: DATA GPIO4, con 10 kohm entre DATA y la alimentación.
// Cada bit es el largo de un pulso alto: unos 27 us es un 0 y 70 us es un 1.
#include <Arduino.h>

const uint8_t DATA = 4;

// Espera mientras el pin siga en `level`; devuelve cuántos us duró, o -1 si nunca cambió.
int lasts(uint8_t level) {
  const unsigned long t0 = micros();
  while (digitalRead(DATA) == level)
    if (micros() - t0 > 200) return -1;
  return micros() - t0;
}

const char *read(float &celsius, float &humidity) {
  uint8_t b[5] = {0, 0, 0, 0, 0};
  pinMode(DATA, OUTPUT);
  digitalWrite(DATA, LOW);
  delay(2);                                       // al menos 1 ms en bajo: "despierta"
  pinMode(DATA, INPUT_PULLUP);
  if (lasts(HIGH) < 0) return "no contesta";      // lo suelta y el sensor lo toma
  if (lasts(LOW) < 0 || lasts(HIGH) < 0) return "no contesta";
  for (uint8_t i = 0; i < 40; i++) {
    if (lasts(LOW) < 0) return "se corto";
    const int us = lasts(HIGH);
    if (us < 0) return "se corto";
    b[i / 8] = b[i / 8] << 1 | (us > 48);
  }
  if ((uint8_t)(b[0] + b[1] + b[2] + b[3]) != b[4]) return "suma mala";
  humidity = (b[0] << 8 | b[1]) / 10.0;
  celsius = ((b[2] & 0x7F) << 8 | b[3]) / 10.0;
  if (b[2] & 0x80) celsius = -celsius;
  return nullptr;
}

void setup() {
  Serial.begin(115200);
  pinMode(DATA, INPUT_PULLUP);
  Serial.println("dht22: una medida cada 2 s");
}

void loop() {
  delay(2100);
  float celsius = 0, humidity = 0;
  const char *problem = read(celsius, humidity);
  if (problem) {
    Serial.print("error: ");
    Serial.println(problem);
    return;
  }
  Serial.print("temperatura: ");
  Serial.print(celsius, 1);
  Serial.print(" humedad: ");
  Serial.println(humidity, 1);
}
