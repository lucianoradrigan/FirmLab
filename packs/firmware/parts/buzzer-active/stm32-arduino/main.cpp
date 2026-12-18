// STM32duino en la NUCLEO-G474RE: el mismo programa que en el Uno, con los mismos nombres de pin
// (la NUCLEO trae el conector del Uno). La lógica es de 3,3 V.
// Zumbador activo en D8: trae su oscilador, así que basta un nivel alto para que suene en su tono.
// Si pide más corriente que la que da el pin (unos 20 mA en el Uno), usa un transistor.
#include <Arduino.h>

const uint8_t BUZZER_PIN = 8;

void beep(uint16_t ms) {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(ms);
  digitalWrite(BUZZER_PIN, LOW);
}

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);
  Serial.println(F("zumbador activo: tres pitidos"));
}

void loop() {
  for (int i = 0; i < 3; i++) {
    beep(150);
    delay(150);
  }
  Serial.println(F("pip pip pip"));
  delay(1500);
}
