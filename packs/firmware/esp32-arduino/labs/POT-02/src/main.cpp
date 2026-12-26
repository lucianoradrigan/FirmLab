// POT-02: cuánta carga queda. El ADC da la tensión, y de ella sale una estimación; el MAX17048 (0x36)
// mide mejor la tensión y estima la carga con un modelo de la celda. Aquí se ven lado a lado.
//
// Conexiones: ADC_BAT GPIO1, DIV_ON GPIO2; MAX17048 en SDA GPIO8 y SCL GPIO9, con su VDD en la celda.
#include <Arduino.h>
#include <Wire.h>

const uint8_t ADC_BAT = 1, DIV_ON = 2, GAUGE = 0x36;
const float RATIO = 2.0;
const int SETTLE_MS = 35, SAMPLES = 64;

float cellVolts() {
  digitalWrite(DIV_ON, HIGH);               // conecta el divisor solo para medir
  delay(SETTLE_MS);
  long mv = 0;
  for (int i = 0; i < SAMPLES; i++) mv += analogReadMilliVolts(ADC_BAT);   // ya calibrado
  digitalWrite(DIV_ON, LOW);
  return mv / (float)SAMPLES / 1000 * RATIO;
}

// Tensión en reposo de una celda de litio (curva ilustrativa): con carga conectada, baja y engaña.
int percentFrom(float v) {
  const float V[] = {3.00, 3.45, 3.68, 3.74, 3.80, 3.87, 3.98, 4.20};
  const int P[] = {0, 5, 10, 20, 40, 60, 80, 100};
  if (v <= V[0]) return 0;
  for (int i = 1; i < 8; i++)
    if (v < V[i]) return P[i - 1] + (P[i] - P[i - 1]) * (v - V[i - 1]) / (V[i] - V[i - 1]);
  return 100;
}

long read16(uint8_t reg) {
  Wire.beginTransmission(GAUGE);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(GAUGE, (uint8_t)2) != 2) return -1;
  const long high = Wire.read();                // primero el byte alto
  return high << 8 | Wire.read();
}

void setup() {
  Serial.begin(115200);
  pinMode(DIV_ON, OUTPUT);
  Wire.begin(8, 9);
}

void loop() {
  const float v = cellVolts();
  const long volts = read16(0x02), charge = read16(0x04);
  Serial.printf("adc: %.2f V, %d %%", v, percentFrom(v));
  if (volts < 0 || charge < 0) Serial.println(" | medidor: no contesta");
  else Serial.printf(" | medidor: %.3f V, %.0f %%\n", volts * 78.125e-6, charge / 256.0);
  delay(1000);
}
