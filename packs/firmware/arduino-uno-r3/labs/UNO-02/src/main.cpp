// UNO-02: a tiny command line on USART0 (115200 8N1). Type a command and press Enter:
//   on       LED L on          off      LED L off
//   blink N  N blinks          status   report the LED and the uptime
// The line is collected byte by byte into a bounded buffer; a line that does not fit is dropped.
#include <Arduino.h>

const uint8_t LED_PIN = LED_BUILTIN;
const size_t LINE_MAX = 32;

char line[LINE_MAX];
size_t length = 0;
bool overflow = false;

void handle(const char *cmd) {
  if (strcmp(cmd, "on") == 0) {
    digitalWrite(LED_PIN, HIGH);
    Serial.println(F("ok: LED on"));
  } else if (strcmp(cmd, "off") == 0) {
    digitalWrite(LED_PIN, LOW);
    Serial.println(F("ok: LED off"));
  } else if (strncmp(cmd, "blink ", 6) == 0) {
    int times = atoi(cmd + 6);
    if (times < 1 || times > 20) {
      Serial.println(F("error: blink 1..20"));
      return;
    }
    for (int i = 0; i < times; i++) {
      digitalWrite(LED_PIN, HIGH);
      delay(150);
      digitalWrite(LED_PIN, LOW);
      delay(150);
    }
    Serial.print(F("ok: blinked "));
    Serial.println(times);
  } else if (strcmp(cmd, "status") == 0) {
    Serial.print(F("LED "));
    Serial.print(digitalRead(LED_PIN) ? F("on") : F("off"));
    Serial.print(F(", uptime "));
    Serial.print(millis() / 1000);
    Serial.println(F(" s"));
  } else if (cmd[0] != '\0') {
    Serial.print(F("unknown command: "));
    Serial.println(cmd);
  }
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  Serial.println(F("UNO-02 ready: on, off, blink N, status"));
}

void loop() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      if (overflow) Serial.println(F("error: line too long"));
      else {
        line[length] = '\0';
        handle(line);
      }
      length = 0;
      overflow = false;
    } else if (length < LINE_MAX - 1) {
      line[length++] = c;
    } else {
      overflow = true;
    }
  }
}
