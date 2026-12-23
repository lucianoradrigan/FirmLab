#include "Stepper.h"

// Dos bobinas a la vez, en el orden en que se dan los pines al construirlo: 1010, 0110, 0101, 1001
// (con cuatro cables) o 01, 11, 10, 00 (con dos).
static const uint8_t FOUR[4] = {0b1010, 0b0110, 0b0101, 0b1001};
static const uint8_t TWO[4] = {0b01, 0b11, 0b10, 0b00};

Stepper::Stepper(int stepsPerTurn, int pin1, int pin2) : pins_{(uint8_t)pin1, (uint8_t)pin2, 0, 0}, count_(2), stepsPerTurn_(stepsPerTurn) {
  for (uint8_t i = 0; i < count_; i++) pinMode(pins_[i], OUTPUT);
}

Stepper::Stepper(int stepsPerTurn, int pin1, int pin2, int pin3, int pin4)
    : pins_{(uint8_t)pin1, (uint8_t)pin2, (uint8_t)pin3, (uint8_t)pin4}, count_(4), stepsPerTurn_(stepsPerTurn) {
  for (uint8_t i = 0; i < count_; i++) pinMode(pins_[i], OUTPUT);
}

void Stepper::setSpeed(long rpm) { waitUs_ = 60000000UL / stepsPerTurn_ / rpm; }

void Stepper::write(uint8_t phase) {
  const uint8_t bits = count_ == 4 ? FOUR[phase] : TWO[phase];
  for (uint8_t i = 0; i < count_; i++) digitalWrite(pins_[i], (bits >> (count_ - 1 - i)) & 1);
}

void Stepper::step(int steps) {
  const bool forward = steps > 0;
  for (int left = abs(steps); left > 0;) {
    const unsigned long now = micros();
    if (now - lastUs_ < waitUs_) continue;
    lastUs_ = now;
    phase_ = (phase_ + (forward ? 1 : 3)) % 4;
    write(phase_);
    left--;
  }
}
