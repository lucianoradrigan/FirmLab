// POT-01: la tensión de una celda por el ADC. Divisor de 100k y 100k que se conecta solo para medir,
// 100 nF que hay que esperar, la calibración de fábrica del chip y una propia, de dos puntos.
//
// Conexiones: ADC_BAT en GPIO1 y DIV_ON en GPIO2. Orden por el monitor: real 3.85 (lo que dice el multímetro)
#include <Arduino.h>

const uint8_t ADC_BAT = 1, DIV_ON = 2;
const float RATIO = (100.0 + 100.0) / 100.0;   // (arriba + abajo) / abajo
const int SETTLE_MS = 35;                      // 7 veces 50k x 100 nF
const int SAMPLES = 64;
float fix = 0;                                 // lo que este chip lee de menos, en V

float cellVolts() {
  digitalWrite(DIV_ON, HIGH);               // conecta el divisor solo para medir
  delay(SETTLE_MS);
  long mv = 0;
  for (int i = 0; i < SAMPLES; i++) mv += analogReadMilliVolts(ADC_BAT);   // ya calibrado
  digitalWrite(DIV_ON, LOW);
  return mv / (float)SAMPLES / 1000 * RATIO;
}

void setup() {
  Serial.begin(115200);
  pinMode(DIV_ON, OUTPUT);
}

void loop() {
  const float v = cellVolts();
  Serial.printf("celda: %.3f V, corregida: %.3f V\n", v, v + fix);
  if (Serial.available()) {
    const String order = Serial.readStringUntil('\n');
    if (order.startsWith("real ")) {
      fix = order.substring(5).toFloat() - v;
      Serial.printf("correccion: %+.3f V\n", fix);
    }
  }
  delay(965);
}
