// FirmLab (Etapa 24). Timer1 en PWM rápido con tope ICR1: 16 MHz / 8 = 2 MHz, 40 000 cuentas = 20 ms
// (50 Hz). Cada cuenta dura 0,5 µs: el ancho del pulso en µs por dos va a OCR1A (D9) u OCR1B (D10).
#include "Servo.h"

static uint8_t timerUsers = 0;

static void timerStart() {
  TCCR1A = _BV(WGM11);
  TCCR1B = _BV(WGM13) | _BV(WGM12) | _BV(CS11);
  ICR1 = 39999;
}

uint8_t Servo::attach(int pin) { return attach(pin, minUs_, maxUs_); }

uint8_t Servo::attach(int pin, int minUs, int maxUs) {
  if (pin != 9 && pin != 10) return 0;   // solo D9 y D10 tienen salida del Timer1
  if (pin_ < 0 && timerUsers++ == 0) timerStart();
  pin_ = pin;
  minUs_ = minUs;
  maxUs_ = maxUs;
  pinMode(pin, OUTPUT);
  if (pin == 9) TCCR1A |= _BV(COM1A1);
  else TCCR1A |= _BV(COM1B1);
  writeMicroseconds(us_);
  return 1;
}

void Servo::detach() {
  if (pin_ < 0) return;
  if (pin_ == 9) TCCR1A &= ~_BV(COM1A1);
  else TCCR1A &= ~_BV(COM1B1);
  digitalWrite(pin_, LOW);
  pin_ = -1;
  if (--timerUsers == 0) TCCR1B = 0;
}

void Servo::write(int value) {
  // Como en Arduino: hasta 180 es un ángulo; más que eso, un pulso en microsegundos.
  if (value <= 180) writeMicroseconds(map(constrain(value, 0, 180), 0, 180, minUs_, maxUs_));
  else writeMicroseconds(value);
}

void Servo::writeMicroseconds(int us) {
  us_ = constrain(us, minUs_, maxUs_);
  if (pin_ == 9) OCR1A = (uint16_t)us_ * 2;
  else if (pin_ == 10) OCR1B = (uint16_t)us_ * 2;
}

int Servo::read() { return map(us_, minUs_, maxUs_, 0, 180); }
int Servo::readMicroseconds() { return us_; }
bool Servo::attached() { return pin_ >= 0; }
