/*
 * bmi270.c: ver bmi270.h. Bloque bmi270 (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include "bmi270.h"
#include "bmi270_config_file.h"

/* Mapa de registros (hoja de datos BST-BMI270-DS000, "Register map"). */
#define REG_CHIP_ID         0x00
#define REG_STATUS          0x03   /* bit 7 drdy_acc, bit 6 drdy_gyr */
#define REG_DATA_ACC_X      0x0C   /* 0x0C..0x17: acc x, y, z y giro x, y, z, LSB primero */
#define REG_INTERNAL_STATUS 0x21
#define REG_ACC_CONF        0x40
#define REG_ACC_RANGE       0x41
#define REG_GYR_CONF        0x42
#define REG_GYR_RANGE       0x43
#define REG_INIT_CTRL       0x59
#define REG_INIT_ADDR_0     0x5B   /* bits 3:0 de la dirección (en palabras de 2 bytes) */
#define REG_INIT_ADDR_1     0x5C   /* bits 11:4 */
#define REG_INIT_DATA       0x5E
#define REG_PWR_CONF        0x7C   /* bit 0 adv_power_save */
#define REG_PWR_CTRL        0x7D   /* bit 1 gyr_en, bit 2 acc_en, bit 3 temp_en */
#define REG_CMD             0x7E

#define CMD_SOFT_RESET      0xB6
#define STATUS_INIT_OK      0x01
#define DRDY_ACC            0x80
#define DRDY_GYR            0x40   /* [banco] */

/* ODR en Hz → código de 4 bits de ACC_CONF / GYR_CONF: 25 Hz = 6, y cada duplicación suma 1. */
static int odr_code(uint16_t hz, uint8_t *code) {
    uint16_t f = 25;
    for (uint8_t c = 6; c <= 0x0D; c++, f = (uint16_t)(f * 2)) {
        if (f == hz) {
            *code = c;
            return SENSOR_OK;
        }
    }
    return SENSOR_ERR_ARG;
}

static int acc_range_code(uint8_t g, uint8_t *code) {
    switch (g) {
        case 2: *code = 0; return SENSOR_OK;
        case 4: *code = 1; return SENSOR_OK;
        case 8: *code = 2; return SENSOR_OK;
        case 16: *code = 3; return SENSOR_OK;
        default: return SENSOR_ERR_ARG;
    }
}

static int gyr_range_code(uint16_t dps, uint8_t *code) {
    switch (dps) {
        case 2000: *code = 0; return SENSOR_OK;
        case 1000: *code = 1; return SENSOR_OK;
        case 500: *code = 2; return SENSOR_OK;
        case 250: *code = 3; return SENSOR_OK;
        case 125: *code = 4; return SENSOR_OK;
        default: return SENSOR_ERR_ARG;
    }
}

/* Sube el archivo de configuración en trozos. Antes de cada trozo, INIT_ADDR dice dónde va
 * (en palabras de 2 bytes): así el bus puede tener un buffer pequeño (31 bytes en Arduino). */
static int upload_config(bmi270_t *dev) {
    const sensor_bus_t *bus = dev->bus;
    size_t chunk = 64;
    if (bus->max_write != 0 && bus->max_write < chunk) chunk = bus->max_write;
    chunk &= ~(size_t)1;  /* un número par de bytes: la dirección es por palabras */
    uint8_t buf[64];
    for (uint16_t offset = 0; offset < BMI270_CONFIG_SIZE; offset = (uint16_t)(offset + chunk)) {
        size_t n = BMI270_CONFIG_SIZE - offset < chunk ? BMI270_CONFIG_SIZE - offset : chunk;
        uint16_t word = offset / 2;
        uint8_t addr[2] = {(uint8_t)(word & 0x0F), (uint8_t)(word >> 4)};
        int err = bus->write(bus->ctx, dev->addr, REG_INIT_ADDR_0, addr, 2);
        if (err != SENSOR_OK) return err;
        BMI270_CONFIG_READ(buf, offset, n);
        err = bus->write(bus->ctx, dev->addr, REG_INIT_DATA, buf, n);
        if (err != SENSOR_OK) return err;
    }
    return SENSOR_OK;
}

int bmi270_internal_status(bmi270_t *dev, uint8_t *status) {
    int err = sensor_bus_read_u8(dev->bus, dev->addr, REG_INTERNAL_STATUS, status);
    if (err == SENSOR_OK) *status &= 0x0F;  /* bits 3:0 = message */
    return err;
}

int bmi270_init(bmi270_t *dev, const sensor_bus_t *bus, uint8_t addr, const bmi270_settings_t *settings) {
    if (dev == 0 || bus == 0 || settings == 0) return SENSOR_ERR_ARG;
    uint8_t odr, acc_range, gyr_range;
    if (odr_code(settings->odr_hz, &odr) != SENSOR_OK || odr > 0x0C) return SENSOR_ERR_ARG;
    if (acc_range_code(settings->acc_range_g, &acc_range) != SENSOR_OK) return SENSOR_ERR_ARG;
    if (gyr_range_code(settings->gyr_range_dps, &gyr_range) != SENSOR_OK) return SENSOR_ERR_ARG;
    dev->bus = bus;
    dev->addr = addr;
    dev->settings = *settings;

    uint8_t id = 0;
    int err = sensor_bus_read_u8(bus, addr, REG_CHIP_ID, &id);
    if (err != SENSOR_OK) return err;
    if (id != BMI270_CHIP_ID) return SENSOR_ERR_ID;

    err = sensor_bus_write_u8(bus, addr, REG_CMD, CMD_SOFT_RESET);
    if (err != SENSOR_OK) return err;
    /* [banco] La hoja de datos pide 2 ms, pero en la IM-V2 el chip no hace ACK hasta 2-4 ms
     * después del reinicio (medido: error de bus a 1 y 2 ms, bien desde 4 ms). Se espera 2 ms
     * y se reintenta la lectura del chip_id hasta 20 ms en total. */
    bus->delay_ms(bus->ctx, 2);
    for (uint8_t intento = 0; intento < 18; intento++) {
        err = sensor_bus_read_u8(bus, addr, REG_CHIP_ID, &id);
        if (err == SENSOR_OK) break;
        bus->delay_ms(bus->ctx, 1);
    }
    if (err != SENSOR_OK) return err;

    /* La secuencia de arranque de la hoja de datos. */
    err = sensor_bus_write_u8(bus, addr, REG_PWR_CONF, 0x00);
    if (err != SENSOR_OK) return err;
    bus->delay_ms(bus->ctx, 1);  /* ≥ 450 µs sin ahorro avanzado antes de escribir más */
    err = sensor_bus_write_u8(bus, addr, REG_INIT_CTRL, 0x00);
    if (err == SENSOR_OK) err = upload_config(dev);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_INIT_CTRL, 0x01);
    if (err != SENSOR_OK) return err;
    bus->delay_ms(bus->ctx, 20);

    uint8_t status = 0;
    err = bmi270_internal_status(dev, &status);
    if (err != SENSOR_OK) return err;
    if (status != STATUS_INIT_OK) return SENSOR_ERR_INIT;

    /* Modo normal: acc + giro encendidos, filtro en modo rendimiento (bit 7) y ancho de banda
     * normal (bwp = 2 en el acelerómetro, 2 en el giro), como en el ejemplo de la hoja de datos. */
    err = sensor_bus_write_u8(bus, addr, REG_PWR_CTRL, 0x0E);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_ACC_CONF, (uint8_t)(0xA0 | odr));
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_ACC_RANGE, acc_range);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_GYR_CONF, (uint8_t)(0xA0 | odr));
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_GYR_RANGE, gyr_range);
    /* Ahorro avanzado apagado; FIFO self wake-up (bit 1) encendido, el valor que recomienda Bosch. */
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_PWR_CONF, 0x02);
    return err;
}

/* int16 crudo → milésimas de la unidad, para un fondo de escala `full` (2 g = 2000 mg). */
static int32_t scale(int16_t raw, int32_t full_milli) {
    return (int32_t)(((int64_t)raw * full_milli) / 32768);
}

int bmi270_read(bmi270_t *dev, bmi270_reading_t *out) {
    uint8_t status = 0;
    int err = sensor_bus_read_u8(dev->bus, dev->addr, REG_STATUS, &status);
    if (err != SENSOR_OK) return err;
    /* [banco] También se espera el giro: justo después de iniciar, el acelerómetro ya tiene
     * datos y el giro todavía no arranca, y la lectura devolvía el giro en 0. */
    if ((status & (DRDY_ACC | DRDY_GYR)) != (DRDY_ACC | DRDY_GYR)) return SENSOR_ERR_NOT_READY;

    uint8_t d[12];
    err = dev->bus->read(dev->bus->ctx, dev->addr, REG_DATA_ACC_X, d, sizeof d);
    if (err != SENSOR_OK) return err;
    for (uint8_t axis = 0; axis < 3; axis++) {
        int16_t acc = (int16_t)((uint16_t)d[2 * axis + 1] << 8 | d[2 * axis]);
        int16_t gyr = (int16_t)((uint16_t)d[6 + 2 * axis + 1] << 8 | d[6 + 2 * axis]);
        out->acc_mg[axis] = scale(acc, (int32_t)dev->settings.acc_range_g * 1000);
        out->gyr_mdps[axis] = scale(gyr, (int32_t)dev->settings.gyr_range_dps * 1000);
    }
    return SENSOR_OK;
}
