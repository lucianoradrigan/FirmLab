// HC-SR04 en el Uno: un pulso de 10 µs en TRIG y el ECHO queda en alto lo que tarda el sonido en
// ir y volver, 58 µs por centímetro. pulseIn() mide ese alto. Espera 60 ms entre mediciones.
// El Uno es de 5 V como el sensor; en una placa de 3,3 V el ECHO necesita un divisor.
#include <Arduino.h>

const uint8_t TRIG = 12, ECHO = 11;

long readCm() {
  // pulseIn() cuenta vueltas de un lazo: las interrupciones del puerto serie (que sigue enviando el
  // texto anterior) le roban ciclos y la distancia sale corta. Antes de medir, que termine.
  Serial.flush();
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  const unsigned long us = pulseIn(ECHO, HIGH, 30000UL);   // sin eco en 30 ms: fuera de alcance
  // Redondeado (+29 es medio centímetro): dividir enteros trunca, y el millis() que interrumpe
  // durante la medición la acorta unos microsegundos.
  return us == 0 ? -1 : (long)((us + 29) / 58);
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.println(F("distancia por ultrasonido"));
}

void loop() {
  const long cm = readCm();
  if (cm < 0) Serial.println(F("distancia: sin eco"));
  else {
    Serial.print(F("distancia: "));
    Serial.print(cm);
    Serial.println(F(" cm"));
  }
  delay(200);
}
