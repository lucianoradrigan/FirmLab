// Colegio · Proyecto extra: Lámpara de colores
// Un LED RGB tiene tres LED dentro: rojo, verde y azul. Mezclando cuánto brilla cada uno
// sale cualquier color. La perilla recorre los colores.
//
// Conexiones (LED RGB de cátodo común: la pata más larga es la común):
//   pata común → GND
//   rojo → resistencia de 220 Ω → pin 9
//   verde → resistencia de 220 Ω → pin 10
//   azul → resistencia de 220 Ω → pin 11
//   potenciómetro: una punta a 5V, la otra a GND, la pata del medio a A0

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_ROJO = 9;
const int PIN_VERDE = 10;
const int PIN_AZUL = 11;
const int PIN_PERILLA = A0;

// Pone los tres brillos, de 0 (apagado) a 255 (al máximo).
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
  Serial.println("Lampara lista: gira la perilla");
}

void loop() {
  int perilla = analogRead(PIN_PERILLA);   // de 0 a 1023

  if (perilla < 512) {
    // Primera mitad: del rojo al verde. Uno baja mientras el otro sube.
    int mezcla = map(perilla, 0, 511, 0, 255);
    ponerColor(255 - mezcla, mezcla, 0);
    Serial.print("rojo y verde: ");
    Serial.println(mezcla);
  } else {
    // Segunda mitad: del verde al azul.
    int mezcla = map(perilla, 512, 1023, 0, 255);
    ponerColor(0, 255 - mezcla, mezcla);
    Serial.print("verde y azul: ");
    Serial.println(mezcla);
  }
  delay(100);
}
