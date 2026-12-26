// POT-09: un nodo a batería. Despierta, prende los 5 V solo mientras los usa, mide y duerme. Con lo que
// tarda despierto y lo que gasta en cada estado, calcula cuántos días da la celda.
//
// Conexiones: EN_5V (TPS61023) GPIO7. Los mA de aquí son de ejemplo: mide los de tu placa.
#include <Arduino.h>
#include <esp_sleep.h>

const uint8_t EN_5V = 7;
const float CELL_MAH = 3350, USABLE = 0.9;
const float AWAKE_MA = 80, SLEEP_MA = 0.035;
const uint32_t SLEEP_S = 10;                     // en el banco, corto; en el campo, 600 o más

RTC_DATA_ATTR uint32_t wakes = 0;                // esta memoria sigue viva al dormir

void setup() {
  const unsigned long t0 = millis();
  Serial.begin(115200);
  pinMode(EN_5V, OUTPUT);
  wakes++;

  digitalWrite(EN_5V, HIGH);
  delay(100);                                    // el sensor de 5 V se estabiliza
  const int reading = analogRead(3);
  digitalWrite(EN_5V, LOW);

  const float awake = (millis() - t0) / 1000.0;
  const float average = (AWAKE_MA * awake + SLEEP_MA * SLEEP_S) / (awake + SLEEP_S);
  Serial.printf("\nvez %lu: lectura %d, despierto %.2f s\n", (unsigned long)wakes, reading, awake);
  Serial.printf("promedio %.3f mA: %.0f dias\n", average, CELL_MAH * USABLE / average / 24);
  Serial.flush();
  esp_sleep_enable_timer_wakeup(SLEEP_S * 1000000ULL);
  esp_deep_sleep_start();                        // despertar es empezar de nuevo por setup()
}

void loop() {}
