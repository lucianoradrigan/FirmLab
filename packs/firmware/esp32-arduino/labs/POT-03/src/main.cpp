// POT-03: una máquina de estados que mira al cargador. El BQ24074 carga y se protege solo; el programa
// sabe en qué etapa va, agrega un límite de temperatura más estrecho y otro de tiempo, y puede cortar.
//
// Conexiones: /PGOOD GPIO4, /CHG GPIO5, CHG_OFF (/CE) GPIO6; TS en GPIO7; la celda por 100k y 220k en GPIO1.
#include <Arduino.h>

const uint8_t PGOOD = 4, CHG = 5, CHG_OFF = 6, TS = 7, CELL = 1;
// 75 uA por un termistor 103AT: menos tensión es más calor.
const int COLD_MV = 1450, COLD_BACK_MV = 1300;   // para cerca de 7,5 C, vuelve cerca de 10,5 C
const int HOT_MV = 380, HOT_BACK_MV = 430;       // para cerca de 43 C, vuelve cerca de 39,5 C
const unsigned long LIMIT_S = 7UL * 3600;        // el temporizador del chip corta a las 6,2 h

enum State { NO_USB, PRECHARGE, CURRENT, VOLTAGE, DONE, COLD, HOT, TIMEOUT };
const char *NAMES[] = {"sin USB", "precarga", "corriente constante", "tension constante", "completa", "muy fria", "muy caliente", "demasiado tiempo"};
State state = NO_USB;

State next(State now, bool usb, bool charging, bool blinking, float volts, int ts, unsigned long seconds) {
  if (!usb) return NO_USB;                       // desconectar borra cualquier falla
  if (now == TIMEOUT) return TIMEOUT;
  if (ts > COLD_MV || (now == COLD && ts > COLD_BACK_MV)) return COLD;
  if (ts < HOT_MV || (now == HOT && ts < HOT_BACK_MV)) return HOT;
  if (now == COLD || now == HOT) return PRECHARGE;   // ya puede: se mira de nuevo desde el principio
  if (seconds > LIMIT_S || blinking) return TIMEOUT;   // /CHG parpadea: venció el temporizador del chip
  if (!charging) return DONE;
  if (volts < 3.0) return PRECHARGE;
  return volts < 4.1 ? CURRENT : VOLTAGE;        // 4,2 V menos lo que puede errar el ADC
}

void setup() {
  Serial.begin(115200);
  pinMode(PGOOD, INPUT_PULLUP);
  pinMode(CHG, INPUT_PULLUP);
  pinMode(CHG_OFF, OUTPUT);                      // nace en bajo: puede cargar
}

void loop() {
  static unsigned long since = 0, changed = 0;
  static bool last = false;
  static int flips = 0;
  const bool low = digitalRead(CHG) == LOW;
  if (low != last) {
    last = low;
    changed = millis();
    flips++;
  }
  const unsigned long quiet = millis() - changed;
  if (quiet > 1000) flips = 0;
  const float volts = analogReadMilliVolts(CELL) * (100 + 220) / 220 / 1000.0;
  const int ts = analogReadMilliVolts(TS);
  const State was = state;
  state = next(state, digitalRead(PGOOD) == LOW, low || quiet < 600, flips >= 4, volts, ts, (millis() - since) / 1000);
  if (state != was) {
    if (was == NO_USB) since = millis();
    Serial.printf("estado: %s\n", NAMES[state]);
    digitalWrite(CHG_OFF, state == COLD || state == HOT || state == TIMEOUT);
    delay(50);                                   // el cargador tarda en cambiar /CHG
  }
  static unsigned long told = 0;
  if (millis() - told >= 2000) {
    told = millis();
    Serial.printf("%s: %.2f V, TS %d mV\n", NAMES[state], volts, ts);
  }
  delay(100);
}
