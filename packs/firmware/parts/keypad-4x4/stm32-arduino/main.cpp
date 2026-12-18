// STM32duino en la NUCLEO-G474RE: el mismo programa que en el Uno, con los mismos nombres de pin
// (la NUCLEO trae el conector del Uno). La lógica es de 3,3 V.
// Teclado matricial 4×4: filas en D2–D5 (salidas), columnas en A0–A3 (entradas con pull-up).
// Barrido: una fila en bajo a la vez; la columna que baja es la de la tecla apretada.
// Antirrebote: una tecla cuenta cuando se lee igual en dos barridos separados por 20 ms.
#include <Arduino.h>

const uint8_t ROWS[4] = {2, 3, 4, 5};
const uint8_t COLS[4] = {A0, A1, A2, A3};
const char KEYS[4][4] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};

char scan() {
  for (uint8_t r = 0; r < 4; r++) {
    digitalWrite(ROWS[r], LOW);
    delayMicroseconds(5);                   // que la línea se asiente
    for (uint8_t c = 0; c < 4; c++) {
      if (digitalRead(COLS[c]) == LOW) {
        digitalWrite(ROWS[r], HIGH);
        return KEYS[r][c];
      }
    }
    digitalWrite(ROWS[r], HIGH);
  }
  return 0;
}

void setup() {
  Serial.begin(115200);
  for (uint8_t r : ROWS) {
    pinMode(r, OUTPUT);
    digitalWrite(r, HIGH);
  }
  for (uint8_t c : COLS) pinMode(c, INPUT_PULLUP);
  Serial.println(F("teclado: aprieta una tecla"));
}

void loop() {
  static char last = 0;
  const char k = scan();
  if (k != last) {
    delay(20);                              // antirrebote: ¿sigue igual 20 ms después?
    if (scan() == k) {
      if (k != 0) {
        Serial.print(F("tecla: "));
        Serial.println(k);
      }
      last = k;
    }
  }
  delay(5);
}
