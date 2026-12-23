// Colegio · Lámpara de colores · Solución del desafío (solo para docentes): cambia de color sola.
// La perilla dice qué tan rápido.
#include <Arduino.h>

const int PIN_ROJO = 9, PIN_VERDE = 10, PIN_AZUL = 11, PIN_PERILLA = A0;
int paso = 0;   // de 0 a 767: rojo → verde → azul → rojo

void ponerColor(int rojo, int verde, int azul) {
  analogWrite(PIN_ROJO, rojo);
  analogWrite(PIN_VERDE, verde);
  analogWrite(PIN_AZUL, azul);
}

void setup() {
  pinMode(PIN_ROJO, OUTPUT);
  pinMode(PIN_VERDE, OUTPUT);
  pinMode(PIN_AZUL, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int mezcla = paso % 256;
  if (paso < 256) ponerColor(255 - mezcla, mezcla, 0);
  else if (paso < 512) ponerColor(0, 255 - mezcla, mezcla);
  else ponerColor(mezcla, 0, 255 - mezcla);
  if (paso % 64 == 0) {
    Serial.print("paso: ");
    Serial.println(paso);
  }
  paso = (paso + 1) % 768;
  delay(map(analogRead(PIN_PERILLA), 0, 1023, 2, 30));
}
