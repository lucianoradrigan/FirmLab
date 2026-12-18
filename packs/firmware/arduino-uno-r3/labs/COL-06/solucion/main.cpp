// Colegio · Proyecto 6 · Solución del desafío (solo para docentes): la melodía suena al apretar
// un botón (pin 2, a GND). Una melodía propia, de ejemplo: «Cumpleaños feliz» (inicio).
#include <Arduino.h>

const int PIN_ZUMBADOR = 8, PIN_BOTON = 2;
const int DO = 262, RE = 294, MI = 330, FA = 349, SOL = 392, LA = 440, SIb = 466, DO2 = 523;
const int NOTAS[] = {DO, DO, RE, DO, FA, MI, DO, DO, RE, DO, SOL, FA};
const int DURACION[] = {200, 200, 400, 400, 400, 800, 200, 200, 400, 400, 400, 800};
const int CANTIDAD = 12;

void tocarMelodia() {
  for (int i = 0; i < CANTIDAD; i++) {
    tone(PIN_ZUMBADOR, NOTAS[i]);
    delay(DURACION[i]);
    noTone(PIN_ZUMBADOR);
    delay(50);
  }
}

void setup() {
  pinMode(PIN_BOTON, INPUT_PULLUP);
  Serial.begin(9600);
  Serial.println("Aprieta el boton para escuchar la melodia");
}

void loop() {
  if (digitalRead(PIN_BOTON) == LOW) {
    Serial.println("tocando...");
    tocarMelodia();
  }
}
