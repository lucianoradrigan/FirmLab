// Encoder rotativo en la ESP32-S3-DevKitC-1: CLK GPIO4, DT GPIO5, SW GPIO6.
#include <Arduino.h>
#ifndef IRAM_ATTR
#define IRAM_ATTR
#endif

const uint8_t CLK_PIN = 4, DT_PIN = 5, SW_PIN = 6;
const int QUARTERS = 4;                       // cambios por cada paso que se siente

// Fila: estado anterior; columna: estado nuevo. Un rebote suma 1 y resta 1: queda en cero.
const int8_t STEP[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};
volatile uint8_t state = 3;
volatile long quarters = 0;

void IRAM_ATTR moved() {
  state = (state << 2 | digitalRead(CLK_PIN) << 1 | digitalRead(DT_PIN)) & 15;
  quarters = quarters + STEP[state];
}

void setup() {
  Serial.begin(115200);
  pinMode(CLK_PIN, INPUT_PULLUP);
  pinMode(DT_PIN, INPUT_PULLUP);
  pinMode(SW_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(CLK_PIN), moved, CHANGE);
  attachInterrupt(digitalPinToInterrupt(DT_PIN), moved, CHANGE);
  Serial.println("encoder: listo");
}

void loop() {
  static long shown = 0;
  static bool wasDown = false;
  noInterrupts();
  const long now = quarters;
  interrupts();
  const long position = (now + (now < 0 ? -QUARTERS / 2 : QUARTERS / 2)) / QUARTERS;
  if (position != shown) {
    shown = position;
    Serial.print("posicion: ");
    Serial.println(position);
  }
  const bool down = digitalRead(SW_PIN) == LOW;
  if (down != wasDown) {
    wasDown = down;
    Serial.println(down ? "pulsador: apretado" : "pulsador: suelto");
    delay(20);                                // deja pasar el rebote del pulsador
  }
}
