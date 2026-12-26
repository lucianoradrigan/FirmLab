// Joystick de dos ejes en la ESP32-S3-DevKitC-1: VRX GPIO1, VRY GPIO2, SW GPIO4.
#include <Arduino.h>

const uint8_t VRX = 1, VRY = 2, SW_PIN = 4;
const float DEAD = 0.08;                       // zona muerta: lo que se mueve sin que nadie lo toque

float readVolts(uint8_t pin) { return analogReadMilliVolts(pin) / 1000.0; }

float middleX, middleY;

// De -100 a 100, medido desde el centro que se vio al partir.
int percent(float volts, float middle) {
  const float part = (volts - middle) / middle;
  if (fabs(part) < DEAD) return 0;
  return constrain((int)lround(part * 100), -100, 100);
}

void setup() {
  Serial.begin(115200);
  pinMode(SW_PIN, INPUT_PULLUP);
  analogSetPinAttenuation(VRX, ADC_11db);
  analogSetPinAttenuation(VRY, ADC_11db);
  middleX = readVolts(VRX);                     // al partir, sin tocarlo
  middleY = readVolts(VRY);
  Serial.println("joystick: listo");
}

void loop() {
  Serial.print("x: ");
  Serial.print(percent(readVolts(VRX), middleX));
  Serial.print(" y: ");
  Serial.print(percent(readVolts(VRY), middleY));
  Serial.println(digitalRead(SW_PIN) == LOW ? " apretado" : "");
  delay(200);
}
