// STM32duino en la NUCLEO-G474RE: el mismo programa que en el Uno, con los mismos nombres de pin
// (la NUCLEO trae el conector del Uno). La lógica es de 3,3 V.
// Motor DC con un TB6612FNG en el Uno. AIN1/AIN2 eligen el sentido, PWMA la velocidad (PWM),
// STBY en alto despierta el driver. El motor va en VM con su propia fuente; nunca en un pin.
// Tabla de verdad (hoja de Toshiba): AIN1=1, AIN2=0 gira en un sentido; 0/1 en el otro;
// 1/1 frena en corto; 0/0 deja el motor libre.
#include <Arduino.h>

const uint8_t AIN1 = 4, AIN2 = 3, PWMA = 5, STBY = 2;

void motor(int speed) {               // -255..255
  digitalWrite(AIN1, speed > 0);
  digitalWrite(AIN2, speed < 0);
  analogWrite(PWMA, abs(speed));
}

void setup() {
  Serial.begin(115200);
  const uint8_t pins[] = {AIN1, AIN2, PWMA, STBY};
  for (uint8_t p : pins) pinMode(p, OUTPUT);
  digitalWrite(STBY, HIGH);
  Serial.println(F("motor: acelera, frena y cambia de sentido"));
}

void loop() {
  const int steps[] = {64, 128, 255, 0, -128, -255, 0};
  for (int s : steps) {
    motor(s);
    Serial.print(F("velocidad: "));
    Serial.println(s);
    delay(700);
  }
  digitalWrite(AIN1, HIGH);           // freno en corto: las dos entradas en alto
  digitalWrite(AIN2, HIGH);
  Serial.println(F("freno"));
  delay(700);
}
