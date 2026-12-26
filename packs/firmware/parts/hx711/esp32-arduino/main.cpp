// HX711 con una celda de carga en la ESP32-S3-DevKitC-1: DOUT GPIO5, SCK GPIO4. Tara al partir y luego gramos.
#include <Arduino.h>

const uint8_t DOUT = 5, SCK_PIN = 4;
const float COUNTS_PER_GRAM = 859.0;      // celda de 5 kg y 2 mV/V: ajústalo con un peso conocido

bool readRaw(long &value) {
  for (unsigned long t = millis(); digitalRead(DOUT) == HIGH;)      // alto: todavía convierte
    if (millis() - t > 1000) return false;
  uint32_t bits = 0;
  noInterrupts();                          // más de 60 us con el reloj en alto lo duerme
  for (uint8_t i = 0; i < 25; i++) {       // 24 bits, y uno más: canal A con ganancia 128
    digitalWrite(SCK_PIN, HIGH);
    delayMicroseconds(1);
    if (i < 24) bits = bits << 1 | digitalRead(DOUT);
    digitalWrite(SCK_PIN, LOW);
    delayMicroseconds(1);
  }
  interrupts();
  value = bits & 0x800000 ? (long)(bits | 0xFF000000) : (long)bits;
  return true;
}

long average(uint8_t n) {
  long sum = 0, value = 0;
  for (uint8_t i = 0; i < n; i++)
    if (readRaw(value)) sum += value / n;
  return sum;
}

long tare = 0;

void setup() {
  Serial.begin(115200);
  pinMode(DOUT, INPUT);
  pinMode(SCK_PIN, OUTPUT);
  digitalWrite(SCK_PIN, LOW);
  tare = average(8);
  Serial.println("hx711: tara lista, pon el peso");
}

void loop() {
  long value;
  if (!readRaw(value)) Serial.println("error: el HX711 no contesta");
  else {
    Serial.print("peso: ");
    Serial.print((value - tare) / COUNTS_PER_GRAM, 1);
    Serial.println(" g");
  }
  delay(300);
}
