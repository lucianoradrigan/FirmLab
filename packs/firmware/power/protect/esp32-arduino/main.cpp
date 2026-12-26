// El programa apaga antes que el protector: el DW01A abre a 2,4 V, y eso ya gasta la celda.
// Mide por el divisor con interruptor: ADC_BAT en GPIO1 y DIV_ON en GPIO2.
#include <Arduino.h>

const uint8_t ADC_BAT = 1, DIV_ON = 2;
const float WARN_V = 3.4, STOP_V = 3.1;     // 3,0 V más los 0,1 V que puede errar el ADC

RTC_DATA_ATTR bool empty = false;           // sobrevive al sueño profundo

float cellVolts() {
  digitalWrite(DIV_ON, HIGH);
  delay(35);
  long mv = 0;
  for (int i = 0; i < 32; i++) mv += analogReadMilliVolts(ADC_BAT);
  digitalWrite(DIV_ON, LOW);
  return mv / 32.0 / 1000 * 2;
}

void sleepMinutes(int minutes) {
  esp_sleep_enable_timer_wakeup(minutes * 60ULL * 1000000);
  Serial.flush();
  esp_deep_sleep_start();
}

void setup() {
  Serial.begin(115200);
  pinMode(DIV_ON, OUTPUT);
  const float v = cellVolts();
  // Sin carga la celda "revive": por eso, para volver, pide más tensión que para apagarse.
  if (empty && v < WARN_V) sleepMinutes(30);
  empty = false;
}

void loop() {
  static int low = 0;
  const float v = cellVolts();
  low = v < STOP_V ? low + 1 : 0;           // tres seguidas: un pico de Wi-Fi no la apaga
  Serial.printf("celda %.2f V%s\n", v, v < WARN_V ? ": poca carga" : "");
  if (low >= 3) {
    Serial.println("celda vacia: a dormir");
    empty = true;
    sleepMinutes(30);
  }
  delay(1000);
}
