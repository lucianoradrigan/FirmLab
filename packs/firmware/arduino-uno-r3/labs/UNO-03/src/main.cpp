// UNO-03: fade an LED on D9 with hardware PWM. D9 is OC1A, Timer1's output A: analogWrite()
// sets its 8-bit compare value, at about 490 Hz on the Uno. The duty cycle goes 0 → 255 → 0.
#include <Arduino.h>

const uint8_t PWM_PIN = 9;        // OC1A (PB1)
const uint8_t STEP = 5;
const unsigned long STEP_MS = 20;

int duty = 0;
int direction = 1;

void setup() {
  pinMode(PWM_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println(F("UNO-03 PWM fade on D9"));
}

void loop() {
  analogWrite(PWM_PIN, duty);
  if (duty == 0 || duty == 255) {
    Serial.print(F("duty "));
    Serial.print(duty * 100 / 255);
    Serial.println(F(" %"));
  }
  duty += direction * STEP;
  if (duty >= 255) {
    duty = 255;
    direction = -1;
  } else if (duty <= 0) {
    duty = 0;
    direction = 1;
  }
  delay(STEP_MS);
}
