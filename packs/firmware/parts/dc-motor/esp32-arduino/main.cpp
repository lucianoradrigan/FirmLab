// Motor DC con un TB6612FNG en la DevKitC-1: AIN1 GPIO10, AIN2 GPIO11, PWMA GPIO12 (LEDC a 20 kHz,
// sobre lo audible), STBY GPIO13. El TB6612FNG acepta la lógica de 3,3 V (VIH = 0,7·VCC con VCC
// a 3,3 V). El motor va en VM con su propia fuente; nunca en un pin.
#include <Arduino.h>

const int AIN1 = 10, AIN2 = 11, PWMA = 12, STBY = 13;

void motor(int speed) {               // -255..255
  digitalWrite(AIN1, speed > 0);
  digitalWrite(AIN2, speed < 0);
  ledcWrite(PWMA, abs(speed));
}

void setup() {
  Serial.begin(115200);
  pinMode(AIN1, OUTPUT);
  pinMode(AIN2, OUTPUT);
  pinMode(STBY, OUTPUT);
  ledcAttach(PWMA, 20000, 8);
  digitalWrite(STBY, HIGH);
  Serial.println("motor: acelera, frena y cambia de sentido");
}

void loop() {
  const int steps[] = {64, 128, 255, 0, -128, -255, 0};
  for (int s : steps) {
    motor(s);
    Serial.printf("velocidad: %d\n", s);
    delay(700);
  }
}
