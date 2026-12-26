// NEMA 17 con un A4988 en la ESP32-S3-DevKitC-1: STEP GPIO4, DIR GPIO5, ENABLE GPIO6.
// VMOT con SU fuente y un condensador de 100 uF al lado; GND común. Ajusta la corriente del driver
// ANTES de conectar el motor, y nunca lo desconectes con la fuente puesta.
#include <Arduino.h>

const uint8_t STEP = 4, DIR = 5, HOLD = 6;
const int MICRO = 16;                 // como estén MS1, MS2 y MS3
const long TURN = 200L * MICRO;
const float START = 200, CRUISE = 600, ACCEL = 1200;   // pasos completos por segundo, y por s2

void move(long n) {
  digitalWrite(DIR, n > 0);
  delayMicroseconds(5);
  const long total = labs(n);
  float speed = START;
  unsigned long due = micros(), period = 0;
  for (long i = 0; i < total; i++) {
    if (i % MICRO == 0) {                // la raíz tarda: se calcula una vez por paso completo
      const long left = (total - i) / MICRO;
      const float down = sqrt(START * START + 2 * ACCEL * left);          // la que aún alcanza a frenar
      speed = min(min(CRUISE, (float)sqrt(speed * speed + 2 * ACCEL)), down);
      period = (unsigned long)(1e6 / (speed * MICRO));
    }
    while ((long)(micros() - due) < 0) {}
    due += period;
    digitalWrite(STEP, HIGH);
    delayMicroseconds(2);
    digitalWrite(STEP, LOW);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(STEP, OUTPUT);
  pinMode(DIR, OUTPUT);
  pinMode(HOLD, OUTPUT);
  digitalWrite(HOLD, LOW);              // en bajo sostiene el motor
  Serial.println("paso a paso: una vuelta por lado");
}

void loop() {
  move(TURN);
  Serial.println("una vuelta a la derecha");
  delay(500);
  move(-TURN);
  Serial.println("una vuelta a la izquierda");
  delay(500);
}
