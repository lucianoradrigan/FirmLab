// Colegio · Proyecto 1: Mi primer LED
// Un LED que se enciende un segundo y se apaga un segundo, para siempre.
//
// Conexiones:
//   pin 13 → resistencia de 220 Ω → pata larga del LED (+)
//   pata corta del LED (−) → GND
// (El Uno ya trae un LED pequeño, marcado «L», conectado al mismo pin 13: también va a parpadear.)

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_LED = 13;    // el pin donde está el LED
const int ESPERA = 1000;   // cuánto dura cada parte, en milisegundos (1000 ms = 1 segundo)

// setup() se ejecuta una sola vez, cuando la placa se enciende.
void setup() {
  pinMode(PIN_LED, OUTPUT);   // el pin 13 va a ENTREGAR electricidad: es una salida
  Serial.begin(9600);         // abre el monitor serie para escribir mensajes
  Serial.println("Hola! Soy tu Arduino.");
}

// loop() se repite una y otra vez, sin parar.
void loop() {
  digitalWrite(PIN_LED, HIGH);   // HIGH = 5 voltios: el LED se enciende
  Serial.println("LED encendido");
  delay(ESPERA);                 // espera un segundo

  digitalWrite(PIN_LED, LOW);    // LOW = 0 voltios: el LED se apaga
  Serial.println("LED apagado");
  delay(ESPERA);
}
