// Colegio · Proyecto 4 · Solución del desafío (solo para docentes): la perilla cambia la velocidad.
// Girada a un lado, el LED parpadea rápido (50 ms); al otro, lento (1 s).
#include <Arduino.h>

const int PIN_PERILLA = A0, PIN_LED = 9;

void setup() {
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int perilla = analogRead(PIN_PERILLA);
  int espera = map(perilla, 0, 1023, 50, 1000);
  Serial.print("espera: ");
  Serial.print(espera);
  Serial.println(" ms");
  digitalWrite(PIN_LED, HIGH);
  delay(espera);
  digitalWrite(PIN_LED, LOW);
  delay(espera);
}
