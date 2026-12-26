// Un nodo a batería: despierta, mide, prende los 5 V solo mientras los usa y duerme.
// EN_5V (TPS61023) en GPIO7. Al final, el promedio y las horas que da la celda.
#include <Arduino.h>

const uint8_t EN_5V = 7;
const float CELL_MAH = 3350, USABLE = 0.9;
const float AWAKE_MA = 80, SLEEP_MA = 0.035;    // mide los tuyos: estos son de ejemplo
const int SLEEP_S = 60;

RTC_DATA_ATTR int wakes = 0;

void setup() {
  const unsigned long t0 = millis();
  Serial.begin(115200);
  digitalWrite(EN_5V, LOW);
  pinMode(EN_5V, OUTPUT);
  wakes++;

  digitalWrite(EN_5V, HIGH);                    // el sensor de 5 V, solo este rato
  delay(100);
  const int reading = analogRead(1);
  digitalWrite(EN_5V, LOW);

  const float awake = (millis() - t0) / 1000.0;
  const float average = (AWAKE_MA * awake + SLEEP_MA * SLEEP_S) / (awake + SLEEP_S);
  Serial.printf("vez %d: lectura %d, despierto %.2f s\n", wakes, reading, awake);
  Serial.printf("promedio %.3f mA: %.0f dias\n", average, CELL_MAH * USABLE / average / 24);
  Serial.flush();
  esp_sleep_enable_timer_wakeup(SLEEP_S * 1000000ULL);
  esp_deep_sleep_start();
}

void loop() {}
