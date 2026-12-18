// Colegio · Proyecto 6: Melodía
// Un zumbador pasivo toca una melodía corta. Cada nota es una frecuencia: cuántas veces
// por segundo vibra el zumbador (en hercios, Hz). Más vibraciones = sonido más agudo.
//
// Conexiones:
//   pin 8 → pata + del zumbador pasivo;  la otra pata → GND
// (Usa un zumbador PASIVO: el activo tiene su propio tono y no puede tocar notas.)

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_ZUMBADOR = 8;

// Las notas de la escala, en Hz (la cuarta octava del piano).
const int DO = 262;
const int RE = 294;
const int MI = 330;
const int FA = 349;
const int SOL = 392;
const int LA = 440;
const int SILENCIO = 0;

// La melodía: una lista de notas y, en la otra lista, cuánto dura cada una (ms).
// Es el comienzo de «Estrellita, ¿dónde estás?».
const int NOTAS[] = {DO, DO, SOL, SOL, LA, LA, SOL, SILENCIO};
const int DURACION[] = {400, 400, 400, 400, 400, 400, 800, 1500};
const int CANTIDAD = 8;   // cuántas notas tiene la lista

void setup() {
  pinMode(PIN_ZUMBADOR, OUTPUT);
  Serial.begin(9600);
  Serial.println("Melodia lista");
}

void loop() {
  for (int i = 0; i < CANTIDAD; i++) {      // i va de 0 a 7: una vuelta por nota
    if (NOTAS[i] == SILENCIO) {
      noTone(PIN_ZUMBADOR);
      Serial.println("silencio");
    } else {
      tone(PIN_ZUMBADOR, NOTAS[i]);         // empieza a sonar la nota
      Serial.print("nota: ");
      Serial.print(NOTAS[i]);
      Serial.println(" Hz");
    }
    delay(DURACION[i]);
    noTone(PIN_ZUMBADOR);                    // una pausa cortita separa las notas
    delay(50);
  }
}
