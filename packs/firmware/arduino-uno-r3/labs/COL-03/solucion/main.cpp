// Colegio · Proyecto 3 · Solución del desafío (solo para docentes): tres modos con un botón.
// Cada apretón pasa al modo siguiente: apagado → encendido → parpadeando → apagado…
#include <Arduino.h>

const int PIN_BOTON = 2, PIN_LED = 13;
int modo = 0;                 // 0 = apagado, 1 = encendido, 2 = parpadeando
int lecturaAnterior = HIGH;
unsigned long ultimoCambio = 0;
bool parpadeoEncendido = false;

void setup() {
  pinMode(PIN_BOTON, INPUT_PULLUP);
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int lectura = digitalRead(PIN_BOTON);
  if (lecturaAnterior == HIGH && lectura == LOW) {
    delay(50);
    if (digitalRead(PIN_BOTON) == LOW) {
      modo = (modo + 1) % 3;   // % 3 vuelve a 0 después del 2
      Serial.print("modo: ");
      Serial.println(modo == 0 ? "apagado" : modo == 1 ? "encendido" : "parpadeando");
    }
  }
  lecturaAnterior = lectura;

  if (modo == 0) digitalWrite(PIN_LED, LOW);
  if (modo == 1) digitalWrite(PIN_LED, HIGH);
  if (modo == 2 && millis() - ultimoCambio > 300) {
    // Sin delay(): así el botón se sigue leyendo mientras el LED parpadea.
    parpadeoEncendido = !parpadeoEncendido;
    digitalWrite(PIN_LED, parpadeoEncendido ? HIGH : LOW);
    ultimoCambio = millis();
  }
}
