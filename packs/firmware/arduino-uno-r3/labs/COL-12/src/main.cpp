// Colegio · Proyecto extra: Tira arcoíris
// Ocho LED de colores en una sola tira, con un solo cable de datos. Cada LED tiene un número,
// de 0 a 7, y un «for» los pinta todos. El botón cambia el dibujo.
//
// Conexiones:
//   tira: 5V → 5V, GND → GND, DIN (entrada de datos) → pin 6
//   botón: una pata a GND, la otra al pin 2 (usa la resistencia interna, INPUT_PULLUP)
// Cada LED en blanco al máximo pide unos 60 mA: ocho son 480 mA, casi todo lo que da el USB
// (500 mA). Por eso el brillo va limitado: no lo subas.

#include <Arduino.h>            // en el IDE de Arduino esta línea no hace falta
#include <Adafruit_NeoPixel.h>  // la librería que sabe hablar con la tira

const int PIN_TIRA = 6;
const int PIN_BOTON = 2;
const int CUANTOS = 8;       // LED de la tira
const int BRILLO = 40;       // de 0 a 255: con 40, la tira completa pide menos de 80 mA

Adafruit_NeoPixel tira(CUANTOS, PIN_TIRA);

int dibujo = 0;              // 0: arcoíris, 1: un punto que corre, 2: apagada
int cuenta = 0;              // avanza en cada vuelta: mueve los dibujos
int antes = HIGH;            // cómo estaba el botón en la vuelta anterior

void setup() {
  pinMode(PIN_BOTON, INPUT_PULLUP);
  Serial.begin(9600);
  tira.begin();
  tira.setBrightness(BRILLO);
  Serial.println("dibujo: arcoiris");
}

void loop() {
  // ¿Se acaba de apretar el botón? Pasamos al dibujo que sigue.
  int ahora = digitalRead(PIN_BOTON);
  if (antes == HIGH && ahora == LOW) {
    dibujo = (dibujo + 1) % 3;
    if (dibujo == 0) Serial.println("dibujo: arcoiris");
    if (dibujo == 1) Serial.println("dibujo: punto");
    if (dibujo == 2) Serial.println("dibujo: apagada");
  }
  antes = ahora;

  // Pinta los ocho LED, uno por uno, y después los muestra todos juntos.
  for (int i = 0; i < CUANTOS; i++) {
    if (dibujo == 0) {
      // Cada LED toma un color distinto de la rueda, y la rueda gira con «cuenta».
      tira.setPixelColor(i, tira.ColorHSV((i * 8 + cuenta) * 1024L));
    } else if (dibujo == 1 && i == (cuenta / 4) % CUANTOS) {
      tira.setPixelColor(i, 255, 120, 0);
    } else {
      tira.setPixelColor(i, 0, 0, 0);
    }
  }
  tira.show();
  cuenta = cuenta + 1;
  delay(40);
}
