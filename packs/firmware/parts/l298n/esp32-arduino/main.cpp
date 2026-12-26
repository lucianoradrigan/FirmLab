// Dos motores con un módulo L298N en la ESP32-S3-DevKitC-1: ENA GPIO4, IN1 GPIO5, IN2 GPIO6, ENB GPIO7, IN3 GPIO15, IN4 GPIO16.
// Saca los puentes de ENA y ENB. Los motores van a la bornera con su propia fuente; GND común.
#include <Arduino.h>

const uint8_t ENA = 4, IN1 = 5, IN2 = 6, ENB = 7, IN3 = 15, IN4 = 16;
const uint8_t PINS[] = {ENA, IN1, IN2, ENB, IN3, IN4};

// De -255 a 255: IN1 e IN2 dicen el sentido y ENA, la velocidad.
void motor(uint8_t enable, uint8_t in1, uint8_t in2, int speed) {
  digitalWrite(in1, speed > 0);
  digitalWrite(in2, speed < 0);
  analogWrite(enable, abs(speed));
}
void motorA(int speed) { motor(ENA, IN1, IN2, speed); }
void motorB(int speed) { motor(ENB, IN3, IN4, speed); }

void setup() {
  Serial.begin(115200);
  for (uint8_t p : PINS) pinMode(p, OUTPUT);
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
