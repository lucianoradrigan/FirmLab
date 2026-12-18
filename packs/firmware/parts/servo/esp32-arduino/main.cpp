// Servo en la ESP32-S3-DevKitC-1 con Arduino-ESP32: el LEDC genera 50 Hz con 14 bits de
// resolución en GPIO18, y el pulso se escribe en cuentas (20 ms = 16384 cuentas).
// El servo va con su propia fuente de 5 V; su señal acepta el alto de 3,3 V. GND común.
#include <Arduino.h>

const int SERVO_PIN = 18;
const uint32_t HZ = 50, BITS = 14, TOP = (1u << BITS);

void servoAngle(int deg) {
  const uint32_t us = map(deg, 0, 180, 1000, 2000);
  ledcWrite(SERVO_PIN, us * TOP / 20000);
}

void setup() {
  Serial.begin(115200);
  ledcAttach(SERVO_PIN, HZ, BITS);
  Serial.println("servo: barrido de 0 a 180 grados");
}

void loop() {
  for (int deg = 0; deg <= 180; deg += 30) {
    servoAngle(deg);
    Serial.printf("angulo: %d\n", deg);
    delay(500);
  }
}
