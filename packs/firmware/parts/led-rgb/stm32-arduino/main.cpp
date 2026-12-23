// LED RGB en la NUCLEO-G474RE: R D9 (TIM3), G D10 (TIM4), B D5 (TIM3, otro canal).
// Cada color lleva su propia resistencia. Con cátodo común la pata larga va a GND; con ánodo común,
// a la alimentación, y el que enciende es el nivel bajo.
#include <Arduino.h>

const uint8_t R = 9, G = 10, B = 5;
const bool COMMON_ANODE = false;     // true: la pata común va a la alimentación y el color se invierte

void color(uint8_t r, uint8_t g, uint8_t b) {
  analogWrite(R, COMMON_ANODE ? 255 - r : r);
  analogWrite(G, COMMON_ANODE ? 255 - g : g);
  analogWrite(B, COMMON_ANODE ? 255 - b : b);
}

void setup() {
  Serial.begin(115200);
  const uint8_t pins[] = {R, G, B};
  for (uint8_t p : pins) pinMode(p, OUTPUT);
  Serial.println("rgb: rojo, amarillo, verde, celeste, azul, morado");
}

void loop() {
  const uint8_t list[][3] = {{255, 0, 0}, {255, 120, 0}, {0, 255, 0}, {0, 180, 180}, {0, 0, 255}, {140, 0, 200}};
  for (const auto &c : list) {
    color(c[0], c[1], c[2]);
    Serial.print("color: ");
    Serial.print(c[0]);
    Serial.print(", ");
    Serial.print(c[1]);
    Serial.print(", ");
    Serial.println(c[2]);
    delay(800);
  }
}
