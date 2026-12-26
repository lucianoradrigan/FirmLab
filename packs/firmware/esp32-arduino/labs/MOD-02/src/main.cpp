// MOD-02: por qué se reinició. Cuenta los arranques en la memoria RTC, dice el motivo de cada uno y
// provoca tres a pedido: por programa, por un puntero nulo y por un bucle que no suelta el procesador.
//
// Órdenes por el monitor: reset · nulo · cuelgue
#include <Arduino.h>
#include <esp_system.h>
#include <esp_task_wdt.h>

RTC_NOINIT_ATTR uint32_t magic, boots;     // no se borran con un reset; sí al quitar la alimentación
const uint32_t MAGIC = 0x46524D4C;

const char *why(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON: return "encendido o boton EN";
    case ESP_RST_SW: return "lo pidio el programa";
    case ESP_RST_PANIC: return "el programa fallo (panico)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT: return "perro guardian: se colgo";
    case ESP_RST_BROWNOUT: return "brownout: bajo la tension";
    case ESP_RST_DEEPSLEEP: return "desperto del sueno profundo";
    default: return "otro";
  }
}

struct Sensor { int value; };
Sensor *sensor = nullptr;

void setup() {
  Serial.begin(115200);
  if (magic != MAGIC) boots = 0;
  magic = MAGIC;
  boots++;
  const esp_reset_reason_t r = esp_reset_reason();
  Serial.printf("\narranque %lu: %s (%d)\n", (unsigned long)boots, why(r), r);
  const esp_task_wdt_config_t wdt = {.timeout_ms = 3000, .idle_core_mask = 0, .trigger_panic = true};
  esp_task_wdt_reconfigure(&wdt);
  enableLoopWDT();                         // loop() tiene 3 s para volver
}

void loop() {
  static unsigned long last = 0;
  if (millis() - last >= 1000) {
    last = millis();
    Serial.printf("sigo vivo, %lu s\n", last / 1000);
  }
  if (!Serial.available()) return;
  const String order = Serial.readStringUntil('\n');
  if (order.startsWith("reset")) ESP.restart();
  if (order.startsWith("nulo")) Serial.println(sensor->value);
  if (order.startsWith("cuelgue")) while (true) {}
}
