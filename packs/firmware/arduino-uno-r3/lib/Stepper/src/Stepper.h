// FirmLab (Línea T): un motor paso a paso en el Uno, con la misma forma de uso que la librería
// Stepper de Arduino. step() espera a que terminen los pasos. Ver ../README.md.
#pragma once
#include <Arduino.h>

class Stepper {
 public:
  Stepper(int stepsPerTurn, int pin1, int pin2);
  Stepper(int stepsPerTurn, int pin1, int pin2, int pin3, int pin4);
  void setSpeed(long rpm);
  void step(int steps);
  int version() { return 5; }

 private:
  void write(uint8_t phase);
  uint8_t pins_[4];
  uint8_t count_;
  int stepsPerTurn_;
  uint8_t phase_ = 0;
  unsigned long waitUs_ = 0;
  unsigned long lastUs_ = 0;
};
