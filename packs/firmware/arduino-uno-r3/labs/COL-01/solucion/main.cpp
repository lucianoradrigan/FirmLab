// Colegio · Proyecto 1 · Solución del desafío (solo para docentes): SOS en código Morse.
// Punto = destello corto, raya = destello largo (tres puntos). S = ···, O = −−−.
#include <Arduino.h>

const int PIN_LED = 13;
const int PUNTO = 200;   // ms

void destello(int duracion) {
  digitalWrite(PIN_LED, HIGH);
  delay(duracion);
  digitalWrite(PIN_LED, LOW);
  delay(PUNTO);          // pausa entre destellos de una misma letra
}

void letraS() { destello(PUNTO); destello(PUNTO); destello(PUNTO); }
void letraO() { destello(3 * PUNTO); destello(3 * PUNTO); destello(3 * PUNTO); }

void setup() {
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  Serial.println("SOS");
  letraS();
  delay(2 * PUNTO);      // pausa entre letras (3 puntos en total)
  letraO();
  delay(2 * PUNTO);
  letraS();
  delay(6 * PUNTO);      // pausa entre palabras (7 puntos)
}
