// Teclado 4×4 en la DevKitC-1: filas en GPIO38–41 (salidas), columnas en GPIO14, 17, 21 y 47
// (entradas con pull-up). Se evitan los pines de arranque y los de la PSRAM octal (35–37).
#include <Arduino.h>

const int ROWS[4] = {38, 39, 40, 41};
const int COLS[4] = {14, 17, 21, 47};
const char KEYS[4][4] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};

char scan() {
  for (int r = 0; r < 4; r++) {
    digitalWrite(ROWS[r], LOW);
    delayMicroseconds(5);
    for (int c = 0; c < 4; c++)
      if (digitalRead(COLS[c]) == LOW) {
        digitalWrite(ROWS[r], HIGH);
        return KEYS[r][c];
      }
    digitalWrite(ROWS[r], HIGH);
  }
  return 0;
}

void setup() {
  Serial.begin(115200);
  for (int r : ROWS) {
    pinMode(r, OUTPUT);
    digitalWrite(r, HIGH);
  }
  for (int c : COLS) pinMode(c, INPUT_PULLUP);
  Serial.println("teclado: aprieta una tecla");
}

void loop() {
  static char last = 0;
  const char k = scan();
  if (k != last) {
    delay(20);
    if (scan() == k) {
      if (k) Serial.printf("tecla: %c\n", k);
      last = k;
    }
  }
  delay(5);
}
