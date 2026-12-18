// Colegio · Proyecto 7 · Solución del desafío (solo para docentes): el brazo sigue a la perilla.
// Potenciómetro en A0 (como en el proyecto 4) y servo en el pin 9.
#include <Arduino.h>
#include <Servo.h>

Servo brazo;

void setup() {
  Serial.begin(9600);
  brazo.attach(9);
}

void loop() {
  int perilla = analogRead(A0);
  int angulo = map(perilla, 0, 1023, 0, 180);
  brazo.write(angulo);
  Serial.print("brazo: ");
  Serial.print(angulo);
  Serial.println(" grados");
  delay(50);
}
