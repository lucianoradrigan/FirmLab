// STA-04: el BME688 por I²C en la NUCLEO-G474RE con STM32duino, con el MISMO driver que los labs
// ESP-IDF y Arduino-ESP32 (packs/blocks/bme688/bme688.c, sin cambios), sobre un sensor_bus_t
// hecho con Wire. I2C1 en el conector Arduino: SDA = D14 (PB9), SCL = D15 (PB8), como el lab
// HAL ST-25.
//
// Nivel lógico: el bus es de 3,3 V. Un módulo BME688 con pull-ups a 5 V no conviene aunque PB8 y
// PB9 toleren 5 V: usa uno con pull-ups a 3,3 V o un conversor de nivel.
#include <Arduino.h>
#include <Wire.h>
#include "sensor_bus.h"
#include "bme688.h"

static int wire_read(void *, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return SENSOR_ERR_BUS;
  if (Wire.requestFrom(addr, (uint8_t)len) != len) return SENSOR_ERR_BUS;
  for (size_t i = 0; i < len; i++) data[i] = (uint8_t)Wire.read();
  return SENSOR_OK;
}

static int wire_write(void *, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(data, len);
  return Wire.endTransmission() == 0 ? SENSOR_OK : SENSOR_ERR_BUS;
}

// Etapa 18: al menos lo pedido. delay() de STM32duino cuenta con SysTick de 1 ms: uno más lo asegura.
static void wire_delay(void *, uint32_t ms) { delay(ms + 1); }

// El búfer de Wire en STM32duino es de 32 bytes: el registro y 31 de datos.
static const sensor_bus_t i2c_bus = {wire_read, wire_write, wire_delay, nullptr, 31};

static bme688_t bme;
static bool ready = false;

void setup() {
  Serial.begin(115200);
  Wire.setSDA(PB9);
  Wire.setSCL(PB8);
  Wire.begin();
  Wire.setClock(100000);
  const bme688_settings_t settings = {2, 4, 1, 300, 100};
  const int err = bme688_init(&bme, &i2c_bus, BME688_ADDR_LOW, &settings);
  ready = err == SENSOR_OK;
  Serial.print("STA-04: BME688 en 0x76 por PB9/PB8: ");
  Serial.println(ready ? "ok" : "no responde");
}

void loop() {
  if (!ready) return;
  bme688_reading_t r;
  if (bme688_read(&bme, &r) == SENSOR_OK) {
    char out[96];
    snprintf(out, sizeof out, "T=%d.%02d C  P=%lu Pa  H=%lu.%03lu %%  gas=%lu ohm", r.temperature_cc / 100,
             abs(r.temperature_cc) % 100, (unsigned long)r.pressure_pa, (unsigned long)(r.humidity_mpct / 1000),
             (unsigned long)(r.humidity_mpct % 1000), (unsigned long)r.gas_ohm);
    Serial.println(out);
  }
  delay(1000);
}
