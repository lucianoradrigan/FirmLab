// FirmLab (Etapa 24): un teclado matricial, con la misma forma de uso que la librería Keypad de
// Arduino (makeKeymap, getKey, NO_KEY). Filas como salidas, columnas con pull-up. Ver ../README.md.
#pragma once
#include <Arduino.h>

#define NO_KEY '\0'
#define makeKeymap(x) ((char *)x)

class Keypad {
 public:
  Keypad(char *keymap, byte *rowPins, byte *colPins, byte rows, byte cols);
  char getKey();

 private:
  char scan();
  char *keymap_;
  byte *rowPins_;
  byte *colPins_;
  byte rows_;
  byte cols_;
  bool ready_ = false;
  char last_ = NO_KEY;
  char candidate_ = NO_KEY;
  unsigned long since_ = 0;
};
