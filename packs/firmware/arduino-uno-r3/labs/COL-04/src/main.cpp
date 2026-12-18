// Colegio · Proyecto 4: Perilla de brillo
// Al girar la perilla (un potenciómetro), el LED brilla más o menos.
//
// Conexiones:
//   potenciómetro: una punta a 5V, la otra a GND, la pata del medio a A0
//   pin 9 → resistencia de 220 Ω → LED → GND   (el pin 9 tiene el símbolo ~: sirve para analogWrite)

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_PERILLA = A0;
const int PIN_LED = 9;

void setup() {
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Gira la perilla");
}

void loop() {
  // analogRead mide la tensión de A0 y da un número de 0 (0 V) a 1023 (5 V).
  int perilla = analogRead(PIN_PERILLA);

  // analogWrite acepta de 0 (apagado) a 255 (brillo máximo).
  // map() pasa un número de una escala a otra: de 0–1023 a 0–255.
  int brillo = map(perilla, 0, 1023, 0, 255);
  analogWrite(PIN_LED, brillo);

  Serial.print("perilla: ");
  Serial.print(perilla);
  Serial.print("  brillo: ");
  Serial.println(brillo);
  delay(200);   // cinco mediciones por segundo bastan
}
