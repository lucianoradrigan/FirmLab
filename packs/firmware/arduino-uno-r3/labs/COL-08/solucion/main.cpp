// Colegio · Proyecto 8 · Solución del desafío (solo para docentes): sensor de retroceso.
// El zumbador (pin 8) pita más seguido cuanto más cerca está el obstáculo; muy cerca, continuo.
#include <Arduino.h>

const int PIN_TRIG = 12, PIN_ECHO = 11, PIN_ZUMBADOR = 8;

long medirCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  long tiempo = pulseIn(PIN_ECHO, HIGH, 30000);
  if (tiempo == 0) return -1;
  return tiempo / 58;
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  Serial.begin(9600);
}

void loop() {
  long cm = medirCm();
  Serial.print("distancia: ");
  Serial.println(cm);
  if (cm < 0 || cm > 100) {
    noTone(PIN_ZUMBADOR);         // lejos: silencio
    delay(200);
  } else if (cm < 10) {
    tone(PIN_ZUMBADOR, 1500);     // muy cerca: pitido continuo
    delay(100);
  } else {
    tone(PIN_ZUMBADOR, 1500, 60);
    delay(map(cm, 10, 100, 100, 800));   // más cerca, pausa más corta
  }
}
