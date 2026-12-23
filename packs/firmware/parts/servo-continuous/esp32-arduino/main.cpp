// Servo de rotación continua en la ESP32-S3-DevKitC-1 con Arduino-ESP32: el LEDC genera 50 Hz con 14 bits de
// resolución en GPIO18, y el pulso se escribe en cuentas (20 ms = 16384 cuentas).
// El servo va con su propia fuente de 5 V; su señal acepta el alto de 3,3 V. GND común.
// 1500 µs es quieto: el pulso manda la velocidad, no el ángulo.
#include <Arduino.h>

const int SERVO_PIN = 18;
const uint32_t HZ = 50, BITS = 14, TOP = (1u << BITS);

void servoPulse(uint32_t us) {
  ledcWrite(SERVO_PIN, us * TOP / 20000);
}

void setup() {
  Serial.begin(115200);
  ledcAttach(SERVO_PIN, HZ, BITS);
  Serial.println("servo continuo: quieto, a un lado, al otro");
}

void loop() {
  // 1500 µs: quieto. Por debajo gira hacia un lado, por encima hacia el otro; más lejos, más rápido.
  const int pulses[] = {1500, 1300, 1000, 1500, 1700, 2000};
  for (int us : pulses) {
    servoPulse(us);
    Serial.print("pulso: ");
    Serial.println(us);
    delay(900);
  }
}
