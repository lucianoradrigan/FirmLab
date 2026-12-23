// Servo de rotación continua en el Uno, sin librería: el Timer1 genera el pulso de 50 Hz en D9 (OC1A).
// El mismo pulso que un servo de posición, pero manda la velocidad: 1500 µs es quieto.
// Alimenta el servo con su propia fuente de 5 V y une los GND (ver la ficha de la pieza).
#include <Arduino.h>

const uint8_t SERVO_PIN = 9;          // OC1A

// Timer1 en modo PWM rápido con TOP = ICR1: 16 MHz / 8 = 2 MHz, 40000 cuentas = 20 ms.
void servoBegin() {
  pinMode(SERVO_PIN, OUTPUT);
  TCCR1A = _BV(COM1A1) | _BV(WGM11);
  TCCR1B = _BV(WGM13) | _BV(WGM12) | _BV(CS11);
  ICR1 = 39999;
}

// Cada cuenta dura 0,5 µs: el pulso en µs por dos.
void servoPulse(uint16_t us) {
  OCR1A = us * 2;
}

void setup() {
  Serial.begin(115200);
  servoBegin();
  Serial.println(F("servo continuo: quieto, a un lado, al otro"));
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
