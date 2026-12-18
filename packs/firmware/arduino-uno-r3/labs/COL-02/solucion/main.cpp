// Colegio · Proyecto 2 · Solución del desafío (solo para docentes): semáforo peatonal.
// El verde peatonal (pin 9) se enciende solo con el rojo de los autos, y parpadea antes de cambiar.
#include <Arduino.h>

const int ROJO = 12, AMARILLO = 11, VERDE = 10, PEATON = 9;

void soloEncender(int pin) {
  digitalWrite(ROJO, LOW);
  digitalWrite(AMARILLO, LOW);
  digitalWrite(VERDE, LOW);
  digitalWrite(pin, HIGH);
}

void setup() {
  pinMode(ROJO, OUTPUT);
  pinMode(AMARILLO, OUTPUT);
  pinMode(VERDE, OUTPUT);
  pinMode(PEATON, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  soloEncender(ROJO);
  digitalWrite(PEATON, HIGH);
  Serial.println("autos: ROJO  peatones: CRUCEN");
  delay(3000);
  for (int i = 0; i < 4; i++) {        // el verde peatonal parpadea: ¡apúrate!
    digitalWrite(PEATON, LOW);
    delay(250);
    digitalWrite(PEATON, HIGH);
    delay(250);
  }
  digitalWrite(PEATON, LOW);
  soloEncender(VERDE);
  Serial.println("autos: VERDE  peatones: esperen");
  delay(4000);
  soloEncender(AMARILLO);
  Serial.println("autos: AMARILLO");
  delay(1500);
}
