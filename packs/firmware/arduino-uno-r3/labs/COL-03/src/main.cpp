// Colegio · Proyecto 3: Botón que manda
// Cada vez que aprietas el botón, el LED cambia: si estaba apagado se enciende, y al revés.
//
// Conexiones:
//   pin 2 → una pata del botón;  la otra pata del botón → GND
//   pin 13 → resistencia de 220 Ω → LED → GND
// No hace falta resistencia para el botón: usamos la resistencia «pull-up» que trae el Arduino.

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_BOTON = 2;
const int PIN_LED = 13;
const int ANTIRREBOTE = 50;   // milisegundos que esperamos para que el botón deje de «rebotar»

bool ledEncendido = false;    // ¿cómo está el LED ahora?
int vecesApretado = 0;        // cuántas veces se apretó el botón
int lecturaAnterior = HIGH;   // cómo estaba el botón en la vuelta anterior de loop()

void setup() {
  pinMode(PIN_BOTON, INPUT_PULLUP);   // entrada con pull-up: suelto = HIGH, apretado = LOW
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Aprieta el boton");
}

void loop() {
  int lectura = digitalRead(PIN_BOTON);

  // ¿El botón ACABA de apretarse? (antes estaba suelto y ahora está apretado)
  if (lecturaAnterior == HIGH && lectura == LOW) {
    delay(ANTIRREBOTE);                       // esperamos a que el contacto se calme…
    if (digitalRead(PIN_BOTON) == LOW) {      // …y confirmamos que sigue apretado
      ledEncendido = !ledEncendido;           // ! da vuelta el valor: true ↔ false
      digitalWrite(PIN_LED, ledEncendido ? HIGH : LOW);
      vecesApretado = vecesApretado + 1;
      Serial.print("boton apretado ");
      Serial.print(vecesApretado);
      Serial.print(" veces - LED ");
      Serial.println(ledEncendido ? "encendido" : "apagado");
    }
  }
  lecturaAnterior = lectura;
}
