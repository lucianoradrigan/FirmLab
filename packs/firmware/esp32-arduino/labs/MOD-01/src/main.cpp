// MOD-01: el primer programa de una placa propia con el ESP32-S3-WROOM-1. Dice cómo arrancó, cuánta
// memoria tiene y late una vez por segundo: si esto sale por la consola, el circuito mínimo está bien.
//
// Conexiones: 3V3 con 10 uF y 0,1 uF; EN con 10 k a 3V3 y 1 uF a GND; BOOT entre GPIO0 y GND;
//   TXD0 (GPIO43) con 499 ohm en serie y RXD0 (GPIO44) al adaptador; LED con 1 k en GPIO4.
#include <Arduino.h>
#include <esp_system.h>
#include <soc/gpio_reg.h>

const uint8_t LED = 4;

// Los niveles que el chip leyó al soltar EN. Bit 2: GPIO46, bit 3: GPIO0, bit 4: GPIO45, bit 5: GPIO3.
bool strap(int bit) { return REG_READ(GPIO_STRAP_REG) >> bit & 1; }

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  Serial.printf("\nchip: %s, %d nucleos\n", ESP.getChipModel(), ESP.getChipCores());
  Serial.printf("flash: %lu MB\n", (unsigned long)(ESP.getFlashChipSize() >> 20));
  const bool io0 = strap(3), io46 = strap(2);
  Serial.printf("al soltar EN: GPIO0=%d GPIO46=%d\n", io0, io46);
  Serial.println(io0 ? "modo: arranque desde la flash" : "modo: descarga");
  Serial.printf("motivo del reset: %d\n", esp_reset_reason());
}

void loop() {
  static unsigned long beats = 0;
  digitalWrite(LED, beats % 2 == 0);
  Serial.printf("vivo %lu\n", beats++);
  delay(1000);
}
