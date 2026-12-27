// POT-07: tres barreras. El programa avisa y corta primero (3,1 V); el protector DW01A corta después
// (2,4 V, eso ya gasta la celda); el fusible, al final. Un pico de corriente no es una celda vacía.
//
// Conexiones: ADC_BAT GPIO1, DIV_ON GPIO2; LOAD_ON (la carga que se puede cortar) GPIO10.
#include <Arduino.h>
#include <Ticker.h>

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

RTC_NOINIT_ATTR uint32_t memory;                 // sobrevive a un reinicio: no olvida que la celda estaba vacía
const uint32_t WAS_CUT = 0xCE1DA0FF;

// Vigía: si loop() se cuelga 5 s, reinicia; al reiniciar, una resistencia mantiene la carga cortada.
Ticker dog;
volatile unsigned long alive = 0;
void watch() {
  if (millis() - alive < 5000) return;
  digitalWrite(LOAD_ON, LOW);
  ESP.restart();
}

void setup() {
  Serial.begin(115200);
  pinMode(DIV_ON, OUTPUT);
  pinMode(LOAD_ON, OUTPUT);
  dog.attach(1, watch);
}

void loop() {
  alive = millis();
  static int low = 0;
  static bool cut = true;                        // nace cortada: primero mide
  static bool first = true;
  const float v = cellVolts();
  low = v < STOP_V ? low + 1 : 0;                // tres seguidas: un pico no corta
  if (!cut && low >= 3) {
    cut = true;
    memory = WAS_CUT;
    digitalWrite(LOAD_ON, LOW);
    Serial.println("CORTE: celda vacia");
  } else if (cut && v > (first && memory != WAS_CUT ? STOP_V : BACK_V)) {
    cut = false;
    memory = 0;
    digitalWrite(LOAD_ON, HIGH);
    if (!first) Serial.println("vuelve la carga");
  }
  first = false;
  Serial.printf("celda %.2f V%s\n", v, cut ? ", carga cortada" : v < WARN_V ? ", poca carga" : "");
  delay(465);
}
