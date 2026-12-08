// UNO-04: a push button from D2 to GND, read with the ATmega328P's internal pull-up (about
// 30–50 kΩ): released reads HIGH, pressed reads LOW. Each press (debounced in software) toggles
// the LED L and is counted on the serial monitor.
#include <Arduino.h>

const uint8_t BUTTON_PIN = 2;      // PD2 (INT0)
const uint8_t LED_PIN = LED_BUILTIN;
const unsigned long DEBOUNCE_MS = 30;

int stable = HIGH;                 // the debounced level
int lastRead = HIGH;
unsigned long changedAt = 0;
unsigned int presses = 0;

void setup() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println(F("UNO-04 press the button on D2"));
}

void loop() {
  int now = digitalRead(BUTTON_PIN);
  if (now != lastRead) {
    lastRead = now;
    changedAt = millis();
  }
  if (millis() - changedAt >= DEBOUNCE_MS && now != stable) {
    stable = now;
    if (stable == LOW) {
      presses++;
      digitalWrite(LED_PIN, !digitalRead(LED_PIN));
      Serial.print(F("press "));
      Serial.println(presses);
    }
  }
}
