// Motor paso a paso 28BYJ-48 con su plaquita ULN2003 en la DevKitC-1: IN1–IN4 en GPIO4–GPIO7.
// Los cuatro pines van a IN1–IN4 de la plaquita; el motor, con su propia fuente de 5 V (o 3 pilas AA),
// nunca del pin ni del 5V de la placa. Los GND, unidos.
// La caja real es 1:63,68: una vuelta son 4076 medios pasos, no 4096.
// La ULN2003A trabaja con entradas de 3,3 V: al motor le bastan unos 100 mA por bobina.
#include <Arduino.h>

const uint8_t IN[] = {4, 5, 6, 7};   // IN1, IN2, IN3, IN4
// Ocho medios pasos: una bobina, dos, una, dos… El bit 0 es IN1.
const uint8_t SEQ[8] = {0b0001, 0b0011, 0b0010, 0b0110, 0b0100, 0b1100, 0b1000, 0b1001};
const unsigned int US = 1200;      // entre medios pasos: unos 830 por segundo

uint8_t phase = 0;

void halfStep(int dir) {
  phase = (phase + (dir > 0 ? 1 : 7)) % 8;
  for (uint8_t i = 0; i < 4; i++) digitalWrite(IN[i], (SEQ[phase] >> i) & 1);
  delayMicroseconds(US);
}

void turn(long halfSteps) {
  for (long i = labs(halfSteps); i > 0; i--) halfStep(halfSteps > 0 ? 1 : -1);
}

void setup() {
  Serial.begin(115200);
  for (uint8_t p : IN) pinMode(p, OUTPUT);
  Serial.println("paso a paso: media vuelta y vuelta");
}

void loop() {
  turn(2038);                      // media vuelta de verdad: 4076 medios pasos son una vuelta
  Serial.println("medio giro: adelante");
  delay(500);
  turn(-2038);                     // los mismos pasos, al revés: vuelve al punto de partida
  Serial.println("medio giro: atras");
  for (uint8_t p : IN) digitalWrite(p, LOW);   // sin corriente: la caja lo sostiene
  delay(1000);
}
