// ESPA-03: UNO-02 (comandos por serie) en Arduino-ESP32. Devuelve cada línea que recibe y
// entiende tres comandos: "on", "off" y "status".
//
// Lo que cambia frente al Uno: en la DevKitC-1, Serial es UART0 por el puente USB-serie; en la
// IM-V2 es el USB nativo de la ESP32-S3 (USB Serial/JTAG), que no tiene baudios reales: el número
// de Serial.begin() da igual, pero el monitor lo pide.
#include <Arduino.h>
#include "board_pins.h"

static String line;
static bool ledOn = false;

static void setLed(bool on) {
  ledOn = on;
#if defined(BOARD_RGB_PIN)
  rgbLedWrite(BOARD_RGB_PIN, 0, 0, on ? 32 : 0);  // azul
#else
  digitalWrite(BOARD_LED_B, on ? BOARD_LED_ON : BOARD_LED_OFF);
#endif
}

static void handle(const String &cmd) {
  Serial.printf("eco: %s\n", cmd.c_str());
  if (cmd == "on") setLed(true);
  else if (cmd == "off") setLed(false);
  else if (cmd == "status") Serial.printf("LED %s, %lu ms desde el arranque\n", ledOn ? "on" : "off", millis());
  else Serial.println("comandos: on, off, status");
}

void setup() {
  Serial.begin(115200);
#if !defined(BOARD_RGB_PIN)
  for (int pin : {BOARD_LED_R, BOARD_LED_G, BOARD_LED_B}) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, BOARD_LED_OFF);
  }
#endif
  setLed(false);
  Serial.printf("ESPA-03 en %s. Escribe on, off o status.\n", BOARD_NAME);
}

void loop() {
  while (Serial.available()) {
    const char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      line.trim();
      if (line.length()) handle(line);
      line = "";
    } else if (line.length() < 64) {
      line += c;  // una línea larga se corta: el búfer no crece sin límite
    }
  }
}
