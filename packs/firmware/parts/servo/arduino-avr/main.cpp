// Servo en el Uno, sin librería: el Timer1 genera el pulso de 50 Hz en D9 (OC1A).
// El ancho del pulso fija el ángulo: 1000 µs = 0°, 1500 µs = 90°, 2000 µs = 180°.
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

void servoAngle(uint8_t deg) {
  servoPulse(map(deg, 0, 180, 1000, 2000));
}

void setup() {
  Serial.begin(115200);
  servoBegin();
  Serial.println(F("servo: barrido de 0 a 180 grados"));
}

void loop() {
  for (int deg = 0; deg <= 180; deg += 30) {
    servoAngle(deg);
    Serial.print(F("angulo: "));
    Serial.println(deg);
    delay(500);
  }
}
