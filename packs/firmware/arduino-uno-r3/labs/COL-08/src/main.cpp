// Colegio · Proyecto 8: Medidor de distancia
// El sensor HC-SR04 manda un sonido muy agudo (ultrasonido, no lo oímos) y escucha el eco.
// Con el tiempo que tarda el eco en volver calculamos la distancia, como un murciélago.
//
// Conexiones del HC-SR04:
//   VCC → 5V      GND → GND
//   TRIG → pin 12 (por aquí le decimos «dispara»)
//   ECHO → pin 11 (por aquí nos avisa cuánto tardó el eco)

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_TRIG = 12;
const int PIN_ECHO = 11;
const int MUY_CERCA = 10;   // centímetros

// Mide una vez y devuelve la distancia en cm (o -1 si no volvió ningún eco).
long medirCm() {
  // 1. Un pulso de 10 microsegundos en TRIG: el sensor dispara el ultrasonido.
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  // 2. pulseIn mide cuántos microsegundos queda ECHO en HIGH: lo que tardó el eco.
  //    Si en 30 ms no vuelve nada (más de unos 5 m), devuelve 0.
  long tiempo = pulseIn(PIN_ECHO, HIGH, 30000);
  if (tiempo == 0) return -1;

  // 3. El sonido recorre 1 cm en unos 29 µs, y el eco hace ida y vuelta: 58 µs por cm.
  return tiempo / 58;
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  Serial.begin(9600);
  Serial.println("Medidor de distancia listo");
}

void loop() {
  long cm = medirCm();
  if (cm < 0) {
    Serial.println("distancia: nada cerca (sin eco)");
  } else {
    Serial.print("distancia: ");
    Serial.print(cm);
    Serial.print(" cm");
    if (cm < MUY_CERCA) Serial.print("  MUY CERCA!");
    Serial.println();
  }
  delay(300);
}
