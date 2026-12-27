// NEMA 17 con un TMC2209 en la ESP32-S3-DevKitC-1: STEP GPIO4, DIR GPIO5, ENABLE GPIO6 (EN o ENN en el módulo).
// MS1 y MS2 sueltos: 1/8. VMOT (5,5 a 29 V) con SU fuente y 100 uF al lado; GND común.
#include <Arduino.h>

const uint8_t STEP_PIN = 4, DIR_PIN = 5, RELEASE = 6;
const long TURN = 200L * 8;
const unsigned long PERIOD = 800;              // us por micropaso: 47 vueltas por minuto

void turn(bool right) {
  digitalWrite(RELEASE, LOW);                  // sujeta el motor
  digitalWrite(DIR_PIN, right);
  delay(1);
  unsigned long due = micros();
  for (long i = 0; i < TURN; i++) {
    while ((long)(micros() - due) < 0) {}
    due += PERIOD;
    digitalWrite(STEP_PIN, HIGH);
    delayMicroseconds(1);                      // 100 ns como mínimo
    digitalWrite(STEP_PIN, LOW);
  }
  delay(50);                                   // que se detenga antes de soltarlo
  digitalWrite(RELEASE, HIGH);                 // suelto no gasta ni calienta
}

void setup() {
  Serial.begin(115200);
  pinMode(STEP_PIN, OUTPUT);
  pinMode(DIR_PIN, OUTPUT);
  pinMode(RELEASE, OUTPUT);
  digitalWrite(RELEASE, HIGH);
  Serial.println("tmc2209: una vuelta por lado");
}

void loop() {
  turn(true);
  Serial.println("una vuelta a la derecha");
  delay(500);
  turn(false);
  Serial.println("una vuelta a la izquierda");
  delay(500);
}
