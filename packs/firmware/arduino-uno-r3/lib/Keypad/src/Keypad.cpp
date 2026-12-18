// FirmLab (Etapa 24). Barrido: una fila en bajo a la vez; la columna que baja es la de la tecla.
// Una tecla cuenta cuando se lee igual durante 20 ms (antirrebote), y una sola vez por apretón.
#include "Keypad.h"

Keypad::Keypad(char *keymap, byte *rowPins, byte *colPins, byte rows, byte cols)
    : keymap_(keymap), rowPins_(rowPins), colPins_(colPins), rows_(rows), cols_(cols) {}

char Keypad::scan() {
  if (!ready_) {
    for (byte r = 0; r < rows_; r++) {
      pinMode(rowPins_[r], OUTPUT);
      digitalWrite(rowPins_[r], HIGH);
    }
    for (byte c = 0; c < cols_; c++) pinMode(colPins_[c], INPUT_PULLUP);
    ready_ = true;
  }
  for (byte r = 0; r < rows_; r++) {
    digitalWrite(rowPins_[r], LOW);
    delayMicroseconds(5);
    for (byte c = 0; c < cols_; c++) {
      if (digitalRead(colPins_[c]) == LOW) {
        digitalWrite(rowPins_[r], HIGH);
        return keymap_[r * cols_ + c];
      }
    }
    digitalWrite(rowPins_[r], HIGH);
  }
  return NO_KEY;
}

char Keypad::getKey() {
  const char now = scan();
  if (now != candidate_) {
    candidate_ = now;
    since_ = millis();
    return NO_KEY;
  }
  if (now == last_ || millis() - since_ < 20) return NO_KEY;
  last_ = now;
  return now;   // NO_KEY cuando se soltó
}
