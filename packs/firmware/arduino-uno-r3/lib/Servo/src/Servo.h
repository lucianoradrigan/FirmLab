// FirmLab (Etapa 24): un servo en el Uno, con la misma forma de uso que la librería Servo de
// Arduino. El pulso lo genera el Timer1 por hardware: solo en D9 (OC1A) y D10 (OC1B). Ver ../README.md.
#pragma once
#include <Arduino.h>

class Servo {
 public:
  uint8_t attach(int pin);
  uint8_t attach(int pin, int minUs, int maxUs);
  void detach();
  void write(int value);
  void writeMicroseconds(int us);
  int read();
  int readMicroseconds();
  bool attached();

 private:
  int8_t pin_ = -1;
  int minUs_ = 1000;
  int maxUs_ = 2000;
  int us_ = 1500;
};
