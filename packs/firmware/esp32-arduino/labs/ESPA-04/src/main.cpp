// ESPA-04: el BME688 por I²C en Arduino-ESP32, con el MISMO driver que usan los labs ESP-IDF
// (packs/blocks/bme688/bme688.c, sin cambios). El driver no sabe de ESP-IDF ni de Arduino: pide
// un sensor_bus_t (leer, escribir, esperar) y aquí se lo damos hecho con Wire.
//
// Lo que cambia frente al Uno: SDA y SCL se eligen al llamar a Wire.begin() (en el Uno son fijos,
// A4/A5) y el bus es de 3,3 V. Un módulo BME688 de 5 V con pull-ups a 5 V necesita un conversor
// de nivel. La IM-V2 trae el sensor en la placa (0x76) con sus pull-ups.
#include <Arduino.h>
#include <Wire.h>
#include "board_pins.h"
#include "sensor_bus.h"
#include "bme688.h"

static int wire_read(void *, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return SENSOR_ERR_BUS;  // sin ACK: nadie en esa dirección
  if (Wire.requestFrom(addr, (size_t)len) != len) return SENSOR_ERR_BUS;
  for (size_t i = 0; i < len; i++) data[i] = (uint8_t)Wire.read();
  return SENSOR_OK;
}

static int wire_write(void *, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(data, len);
  return Wire.endTransmission() == 0 ? SENSOR_OK : SENSOR_ERR_BUS;
}

// Etapa 18: una espera dura AL MENOS lo pedido. delay(ms) en Arduino-ESP32 es vTaskDelay en
// ticks de 1 ms, y el primer tick puede llegar casi enseguida: un tick más lo garantiza.
static void wire_delay(void *, uint32_t ms) { delay(ms + 1); }

// La Wire de Arduino-ESP32 guarda 128 bytes por transacción: el registro y 127 de datos.
static const sensor_bus_t i2c_bus = {wire_read, wire_write, wire_delay, nullptr, 127};

static bme688_t bme;
static bool ready = false;

void setup() {
  Serial.begin(115200);
  Wire.begin(BOARD_I2C_SDA, BOARD_I2C_SCL, 100000);
  const bme688_settings_t settings = {2, 4, 1, 300, 100};  // os T, P, H; calefactor 300 °C, 100 ms
  const int err = bme688_init(&bme, &i2c_bus, BOARD_BME688_ADDR, &settings);
  ready = err == SENSOR_OK;
  Serial.printf("ESPA-04 en %s: BME688 en 0x%02x por SDA GPIO%d, SCL GPIO%d: %s (%d)\n", BOARD_NAME,
                BOARD_BME688_ADDR, BOARD_I2C_SDA, BOARD_I2C_SCL, ready ? "ok" : "no responde", err);
}

void loop() {
  if (!ready) return;
  bme688_reading_t r;
  if (bme688_read(&bme, &r) == SENSOR_OK) {
    Serial.printf("T=%d.%02d C  P=%lu Pa  H=%lu.%03lu %%  gas=%lu ohm%s\n", r.temperature_cc / 100,
                  abs(r.temperature_cc) % 100, (unsigned long)r.pressure_pa, (unsigned long)(r.humidity_mpct / 1000),
                  (unsigned long)(r.humidity_mpct % 1000), (unsigned long)r.gas_ohm, r.gas_valid ? "" : " (gas sin calentar)");
  }
  delay(1000);
}
