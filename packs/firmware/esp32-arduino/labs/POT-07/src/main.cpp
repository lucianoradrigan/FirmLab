// POT-07: tres barreras. El programa avisa y corta primero (3,1 V); el protector DW01A corta después
// (2,4 V, eso ya gasta la celda); el fusible, al final. Un pico de corriente no es una celda vacía.
//
// Conexiones: ADC_BAT GPIO1, DIV_ON GPIO2; LOAD_ON (la carga que se puede cortar) GPIO10.
#include <Arduino.h>

const uint8_t ADC_BAT = 1, DIV_ON = 2, LOAD_ON = 10;
const float RATIO = 2.0;
const int SETTLE_MS = 35, SAMPLES = 32;
const float WARN_V = 3.4, STOP_V = 3.1, BACK_V = 3.6;   // para volver pide más que para cortar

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
  pinMode(LOAD_ON, OUTPUT);
  digitalWrite(LOAD_ON, HIGH);
}

void loop() {
  static int low = 0;
  static bool cut = false;
  const float v = cellVolts();
  low = v < STOP_V ? low + 1 : 0;                // tres seguidas: un pico no corta
  if (!cut && low >= 3) {
    cut = true;
    digitalWrite(LOAD_ON, LOW);
    Serial.println("CORTE: celda vacia");
  } else if (cut && v > BACK_V) {
    cut = false;
    digitalWrite(LOAD_ON, HIGH);
    Serial.println("vuelve la carga");
  }
  Serial.printf("celda %.2f V%s\n", v, cut ? ", carga cortada" : v < WARN_V ? ", poca carga" : "");
  delay(465);
}
