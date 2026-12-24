// UNO-07: the Uno's half of a conversation with a Raspberry Pi 5. One message is one line ended in
// '\n'. To "ping 7" it answers "pong 7"; to anything else, "error". Its other half is pi/main.py.
// Wires: Uno TX (D1) → 5 V to 3.3 V divider → Pi RX (GPIO15); Pi TX (GPIO14) → Uno RX (D0); GND with GND.
#include <Arduino.h>

const unsigned long BAUD = 115200;
const uint8_t LINE_MAX = 24;

char line[LINE_MAX + 1];
uint8_t length = 0;

void setup() {
  Serial.begin(BAUD);
}

void loop() {
  while (Serial.available()) {
    const char c = (char)Serial.read();
    if (c != '\n') {
      if (length < LINE_MAX) line[length++] = c;
      continue;
    }
    line[length] = '\0';
    length = 0;
    if (strncmp(line, "ping ", 5) == 0) {
      Serial.print(F("pong "));
      Serial.println(line + 5);
    } else {
      Serial.println(F("error"));
    }
  }
}
