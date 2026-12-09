// GOLD-BLOCKS: la prueba de oro de la Etapa 16.3, no un lab. Los drivers C de packs/blocks
// (bme688, bmi270, bmm350, fxl6408) tal como están, compilados para el ATmega328P y corridos en
// avr8js contra los modelos de packages/sim-core. Este archivo solo les da un sensor_bus_t
// hecho con Wire e imprime lo que leen. Si un driver o un modelo se aparta de la hoja de
// datos, packages/sim-core/src/avr/gold.test.ts lo nota. Se compila con `make uno-gold`.
#include <Arduino.h>
#include <Wire.h>
#include "bme688.h"
#include "bmi270.h"
#include "bmm350.h"
#include "fxl6408.h"

static int wire_read(void *ctx, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {
  (void)ctx;
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return SENSOR_ERR_BUS;
  if (Wire.requestFrom(addr, (uint8_t)len) != len) return SENSOR_ERR_BUS;
  for (size_t i = 0; i < len; i++) data[i] = Wire.read();
  return SENSOR_OK;
}

static int wire_write(void *ctx, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {
  (void)ctx;
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(data, len);
  return Wire.endTransmission() == 0 ? SENSOR_OK : SENSOR_ERR_BUS;
}

static void wire_delay(void *ctx, uint32_t ms) {
  (void)ctx;
  delay(ms);
}

// La Wire del Uno guarda 32 bytes: el registro y 31 de datos.
static const sensor_bus_t bus = {wire_read, wire_write, wire_delay, nullptr, 31};

static bme688_t env;
static bmi270_t imu;
static bmm350_t mag;
static fxl6408_t io;

static void result(const char *name, int err) {
  Serial.print(name);
  Serial.print(" init ");
  Serial.println(err);
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  const bme688_settings_t env_cfg = {2, 1, 1, 300, 100};
  result("bme688", bme688_init(&env, &bus, 0x77, &env_cfg));
  const bmi270_settings_t imu_cfg = {100, 2, 2000};
  result("bmi270", bmi270_init(&imu, &bus, 0x68, &imu_cfg));
  uint8_t status = 0;
  bmi270_internal_status(&imu, &status);
  Serial.print("bmi270 status ");
  Serial.println(status);
  result("bmm350", bmm350_init(&mag, &bus, 0x14, 100000, 2));
  int err = fxl6408_init(&io, &bus, 0x44);
  if (err == SENSOR_OK) err = fxl6408_output(&io, 0, 1);
  result("fxl6408", err);
}

void loop() {
  bme688_reading_t e;
  if (bme688_read(&env, &e) == SENSOR_OK) {
    Serial.print("bme688 ");
    Serial.print(e.temperature_cc);
    Serial.print(' ');
    Serial.print(e.pressure_pa);
    Serial.print(' ');
    Serial.print(e.humidity_mpct);
    Serial.print(' ');
    Serial.print(e.gas_ohm);
    Serial.print(' ');
    Serial.println(e.gas_valid);
  }
  bmi270_reading_t m;
  if (bmi270_read(&imu, &m) == SENSOR_OK) {
    Serial.print("bmi270");
    for (int i = 0; i < 3; i++) {
      Serial.print(' ');
      Serial.print(m.acc_mg[i]);
    }
    for (int i = 0; i < 3; i++) {
      Serial.print(' ');
      Serial.print(m.gyr_mdps[i]);
    }
    Serial.println();
  }
  bmm350_reading_t b;
  if (bmm350_read(&mag, &b) == SENSOR_OK) {
    Serial.print("bmm350");
    for (int i = 0; i < 3; i++) {
      Serial.print(' ');
      Serial.print(b.mag_ut[i], 2);
    }
    Serial.print(' ');
    Serial.println(b.temperature_c, 2);
  }
  // El chip select de una SD detrás del expansor: abajo y arriba, una transacción I²C cada vez.
  fxl6408_set(&io, 0, 0);
  fxl6408_set(&io, 0, 1);
  delay(50);
}
