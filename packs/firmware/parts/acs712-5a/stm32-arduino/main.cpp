// ACS712 de 5 A en la NUCLEO-G474RE: OUT A0,
// por un divisor de 10 kohm (arriba) y 20 kohm (abajo): con 5 A su salida llega a 3,4 V.
// La corriente entra y sale por su bornera, en serie con la carga. Al partir, la carga apagada.
#include <Arduino.h>

const uint8_t OUT = A0;
const float VOLTS_PER_AMP = 0.185;          // la versión de 5 A

float readVolts() {
  float sum = 0;
  for (uint8_t i = 0; i < 100; i++) sum += analogRead(OUT) * 3.3 / 1023 * 1.5;
  return sum / 100;
}

float zero = 2.5;

void setup() {
  Serial.begin(115200);
  zero = readVolts();
  Serial.print("acs712: cero en ");
  Serial.print(zero, 3);
  Serial.println(" V");
}

void loop() {
  Serial.print("corriente: ");
  Serial.print((readVolts() - zero) / VOLTS_PER_AMP, 2);
  Serial.println(" A");
  delay(500);
}
