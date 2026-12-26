// Ventilador de 4 hilos en la Arduino Uno R3: PWM D9, TACH D2. El motor va en VM con su fuente de 12 V; GND común.
#include <Arduino.h>
#ifndef IRAM_ATTR
#define IRAM_ATTR
#endif

const uint8_t PWM_PIN = 9, TACH_PIN = 2;
volatile unsigned long pulses = 0;

void IRAM_ATTR tach() { pulses = pulses + 1; }

void pwmBegin() {                              // temporizador 1, 25 kHz en D9 (OC1A)
  pinMode(PWM_PIN, OUTPUT);
  TCCR1A = _BV(COM1A1) | _BV(WGM11);
  TCCR1B = _BV(WGM13) | _BV(CS10);
  ICR1 = 320;                                  // 16 MHz / (2 x 320)
}
void setFan(int percent) { OCR1A = 320L * percent / 100; }

// Cuenta un segundo: dos pulsos por vuelta.
unsigned long readRpm() {
  noInterrupts();
  pulses = 0;
  interrupts();
  delay(1000);
  noInterrupts();
  const unsigned long n = pulses;
  interrupts();
  return n * 60 / 2;
}

void setup() {
  Serial.begin(115200);
  pinMode(TACH_PIN, INPUT_PULLUP);             // colector abierto
  attachInterrupt(digitalPinToInterrupt(TACH_PIN), tach, FALLING);
  pwmBegin();
  Serial.println("ventilador: listo");
}

void loop() {
  const int speeds[] = {100, 50, 20};
  for (int percent : speeds) {
    setFan(percent);
    delay(2000);                               // que llegue a su velocidad
    const unsigned long rpm = readRpm();
    Serial.print(percent);
    Serial.print(" % -> ");
    Serial.print(rpm);
    Serial.println(rpm < 100 ? " rpm: TRABADO" : " rpm");
  }
}
