// Dos motores con un DRV8833 en la NUCLEO-G474RE: AIN1 D5, AIN2 D6, BIN1 D9, BIN2 D10, SLEEP D4.
// Los motores van a VM con su propia fuente; GND común.
#include <Arduino.h>

const uint8_t AIN1 = D5, AIN2 = D6, BIN1 = D9, BIN2 = D10, WAKE = D4;
const uint8_t PINS[] = {AIN1, AIN2, BIN1, BIN2, WAKE};

// De -255 a 255: el PWM va en una entrada y la otra queda en bajo.
void motor(uint8_t in1, uint8_t in2, int speed) {
  analogWrite(in1, speed > 0 ? speed : 0);
  analogWrite(in2, speed < 0 ? -speed : 0);
}
void motorA(int speed) { motor(AIN1, AIN2, speed); }
void motorB(int speed) { motor(BIN1, BIN2, speed); }

void setup() {
  Serial.begin(115200);
  for (uint8_t p : PINS) pinMode(p, OUTPUT);
  digitalWrite(WAKE, HIGH);          // en bajo duerme
  Serial.println("motores: listos");
}

void run(const char *what, int a, int b) {
  motorA(a);
  motorB(b);
  Serial.println(what);
  delay(1200);
}

void loop() {
  run("adelante", 200, 200);
  run("gira en el lugar", 160, -160);
  run("atras", -200, -200);
  run("quieto", 0, 0);
}
