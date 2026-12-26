// NEMA 17 con un DRV8825 en la NUCLEO-G474RE: STEP D3, DIR D4, ENABLE D5, SLEEP D6 (SLEEP unido a RESET).
// M0, M1 y M2 en alto: 1/32. VMOT con SU fuente y 100 uF al lado; GND común.
#include <Arduino.h>

const uint8_t STEP_PIN = D3, DIR_PIN = D4, HOLD = D5, WAKE = D6;
const long TURN = 200L * 32;
const unsigned long PERIOD = 200;              // us por micropaso: 47 vueltas por minuto

void turn(bool right) {
  digitalWrite(WAKE, HIGH);
  delay(2);                                    // despierta en 1,7 ms
  digitalWrite(DIR_PIN, right);
  delayMicroseconds(5);
  unsigned long due = micros();
  for (long i = 0; i < TURN; i++) {
    while ((long)(micros() - due) < 0) {}
    due += PERIOD;
    digitalWrite(STEP_PIN, HIGH);
    delayMicroseconds(3);                      // 1,9 us como mínimo
    digitalWrite(STEP_PIN, LOW);
  }
  delay(50);                                   // que se detenga antes de soltarlo
  digitalWrite(WAKE, LOW);                     // dormido no gasta ni calienta
}

void setup() {
  Serial.begin(115200);
  pinMode(STEP_PIN, OUTPUT);
  pinMode(DIR_PIN, OUTPUT);
  pinMode(HOLD, OUTPUT);
  pinMode(WAKE, OUTPUT);
  digitalWrite(HOLD, LOW);
  Serial.println("drv8825: una vuelta por lado");
}

void loop() {
  turn(true);
  Serial.println("una vuelta a la derecha");
  delay(500);
  turn(false);
  Serial.println("una vuelta a la izquierda");
  delay(500);
}
