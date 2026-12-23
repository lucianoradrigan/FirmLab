// Colegio · Tira arcoíris · Solución del desafío (solo para docentes): un medidor de nivel.
// Se agrega la perilla en A0: enciende de 0 a 8 LED, verdes al principio y rojos al final.
#include <Arduino.h>
#include <Adafruit_NeoPixel.h>

const int PIN_TIRA = 6, PIN_PERILLA = A0, CUANTOS = 8;
Adafruit_NeoPixel tira(CUANTOS, PIN_TIRA);

void setup() {
  Serial.begin(9600);
  tira.begin();
  tira.setBrightness(40);
}

void loop() {
  int nivel = map(analogRead(PIN_PERILLA), 0, 1023, 0, CUANTOS);
  for (int i = 0; i < CUANTOS; i++) {
    if (i >= nivel) tira.setPixelColor(i, 0, 0, 0);
    else if (i < 5) tira.setPixelColor(i, 0, 255, 0);
    else if (i < 7) tira.setPixelColor(i, 255, 160, 0);
    else tira.setPixelColor(i, 255, 0, 0);
  }
  tira.show();
  Serial.print("nivel: ");
  Serial.println(nivel);
  delay(100);
}
