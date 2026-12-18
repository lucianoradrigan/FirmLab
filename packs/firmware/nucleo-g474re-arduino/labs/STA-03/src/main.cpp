// STA-03: UNO-02 (comandos por serie) en la NUCLEO-G474RE con STM32duino. Devuelve cada línea
// y entiende "on", "off" y "status" para LD2 (PA5).
//
// La consola: el USB de la NUCLEO es el del ST-LINK, que hace de puente USB-serie (VCP) con
// PA2 (TX) y PA3 (RX) de la STM32 (UM2505). platformio.ini pone Serial en USART2 por esos pines.
#include <Arduino.h>

static String line;
static bool ledOn = false;

static void setLed(bool on) {
  ledOn = on;
  digitalWrite(LED_BUILTIN, on ? HIGH : LOW);
}

static void handle(const String &cmd) {
  Serial.print("eco: ");
  Serial.println(cmd);
  if (cmd == "on") setLed(true);
  else if (cmd == "off") setLed(false);
  else if (cmd == "status") {
    Serial.print("LED ");
    Serial.print(ledOn ? "on" : "off");
    Serial.print(", ");
    Serial.print(millis());
    Serial.println(" ms desde el arranque");
  } else Serial.println("comandos: on, off, status");
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  setLed(false);
  Serial.begin(115200);
  Serial.println("STA-03 en la NUCLEO-G474RE. Escribe on, off o status.");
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
      line += c;
    }
  }
}
