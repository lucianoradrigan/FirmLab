// Bomba de agua de 5 V con su MOSFET en la ESP32-S3-DevKitC-1: IN GPIO4. Va en VM con su propia fuente; GND común.
#include <Arduino.h>

const uint8_t IN = 4;
const float ML_PER_S = 25;                     // 90 litros por hora: mide la tuya con un vaso
const unsigned long MAX_MS = 8000;             // pase lo que pase, no riega más que esto

void water(float ml) {
  const unsigned long ms = min((unsigned long)(1000 * ml / ML_PER_S), MAX_MS);
  digitalWrite(IN, HIGH);
  delay(ms);
  digitalWrite(IN, LOW);
  Serial.print("regado: ");
  Serial.print(ML_PER_S * ms / 1000, 0);
  Serial.println(" ml");
}

void setup() {
  digitalWrite(IN, LOW);                       // apagada antes de ser salida
  pinMode(IN, OUTPUT);
  Serial.begin(115200);
  Serial.println("bomba: lista");
}

void loop() {
  water(50);
  delay(3000);                                 // de verdad: horas, y según la humedad del suelo
}
