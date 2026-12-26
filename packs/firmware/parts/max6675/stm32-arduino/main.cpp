// MAX6675 con un termopar K en la NUCLEO-G474RE: SO D12, SCK D13, CS D10. Se lee a mano, bit por bit, cada medio segundo.
#include <Arduino.h>

const uint8_t CLOCK = D13, SELECT = D10, DATA = D12;

void setup() {
  Serial.begin(115200);
  pinMode(CLOCK, OUTPUT);
  pinMode(SELECT, OUTPUT);
  pinMode(DATA, INPUT);
  digitalWrite(CLOCK, LOW);
  digitalWrite(SELECT, HIGH);              // en alto convierte
  Serial.println("max6675: listo");
}

void loop() {
  delay(500);                              // una conversión tarda hasta 0,22 s
  digitalWrite(SELECT, LOW);               // detiene la conversión y pone el primer bit
  delayMicroseconds(2);
  uint16_t bits = 0;
  for (uint8_t i = 0; i < 16; i++) {
    digitalWrite(CLOCK, HIGH);
    delayMicroseconds(1);
    bits = bits << 1 | digitalRead(DATA);
    digitalWrite(CLOCK, LOW);
    delayMicroseconds(1);
  }
  digitalWrite(SELECT, HIGH);
  if (bits & 0x8002) Serial.println("error: el MAX6675 no contesta");
  else if (bits & 0x04) Serial.println("error: termopar abierto");
  else {
    Serial.print("temperatura: ");
    Serial.print((bits >> 3) * 0.25, 2);
    Serial.println(" C");
  }
}
