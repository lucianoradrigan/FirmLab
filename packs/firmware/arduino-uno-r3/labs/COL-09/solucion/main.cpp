// Colegio · Proyecto 9 · Solución del desafío (solo para docentes): tres errores bloquean el
// teclado 10 segundos con una sirena.
#include <Arduino.h>
#include <Keypad.h>

const int PIN_ZUMBADOR = 8;
const String CLAVE = "1234";
const byte FILAS = 4, COLUMNAS = 4;
char teclas[FILAS][COLUMNAS] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};
byte pinesFilas[FILAS] = {2, 3, 4, 5};
byte pinesColumnas[COLUMNAS] = {A0, A1, A2, A3};
Keypad teclado = Keypad(makeKeymap(teclas), pinesFilas, pinesColumnas, FILAS, COLUMNAS);

String escrito = "";
int errores = 0;

void sirena(int segundos) {
  unsigned long fin = millis() + segundos * 1000UL;
  while (millis() < fin) {             // sube y baja: 600 Hz ↔ 1200 Hz
    for (int f = 600; f <= 1200; f += 50) { tone(PIN_ZUMBADOR, f); delay(15); }
    for (int f = 1200; f >= 600; f -= 50) { tone(PIN_ZUMBADOR, f); delay(15); }
  }
  noTone(PIN_ZUMBADOR);
}

void setup() {
  Serial.begin(9600);
  Serial.println("alarma: ACTIVADA");
}

void loop() {
  char tecla = teclado.getKey();
  if (tecla == NO_KEY) return;
  if (tecla != '#') {
    escrito = escrito + tecla;
    return;
  }
  if (escrito == CLAVE) {
    errores = 0;
    Serial.println("clave correcta: alarma DESACTIVADA");
  } else {
    errores = errores + 1;
    Serial.print("clave incorrecta (");
    Serial.print(errores);
    Serial.println(" de 3)");
    if (errores >= 3) {
      Serial.println("teclado BLOQUEADO 10 s");
      sirena(10);
      errores = 0;
      Serial.println("teclado desbloqueado");
    }
  }
  escrito = "";
}
