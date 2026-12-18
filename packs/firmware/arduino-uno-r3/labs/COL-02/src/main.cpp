// Colegio · Proyecto 2: Semáforo
// Tres LED (rojo, amarillo y verde) que cambian como un semáforo de verdad.
//
// Conexiones (cada LED con su resistencia de 220 Ω, la pata corta a GND):
//   pin 12 → LED rojo
//   pin 11 → LED amarillo
//   pin 10 → LED verde

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int ROJO = 12;
const int AMARILLO = 11;
const int VERDE = 10;

// Cuánto dura cada luz, en milisegundos.
const int TIEMPO_ROJO = 4000;
const int TIEMPO_VERDE = 4000;
const int TIEMPO_AMARILLO = 1500;

// Una función propia: enciende un solo LED y apaga los otros dos.
// Así no repetimos las mismas tres líneas en cada luz.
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
  Serial.begin(9600);
  Serial.println("Semaforo listo");
}

void loop() {
  soloEncender(ROJO);
  Serial.println("semaforo: ROJO (alto)");
  delay(TIEMPO_ROJO);

  soloEncender(VERDE);
  Serial.println("semaforo: VERDE (avanza)");
  delay(TIEMPO_VERDE);

  soloEncender(AMARILLO);
  Serial.println("semaforo: AMARILLO (cuidado)");
  delay(TIEMPO_AMARILLO);
}
