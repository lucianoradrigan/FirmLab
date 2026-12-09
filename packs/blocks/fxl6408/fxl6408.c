/*
 * fxl6408.c: ver fxl6408.h. Bloque fxl6408 (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include "fxl6408.h"

/* Mapa de registros (hoja de datos FXL6408/D, "Register Map"). */
#define REG_DEVICE_ID    0x01   /* bits 7:5 fabricante (101), bit 0 SW_RST */
#define REG_DIRECTION    0x03   /* 1 = salida */
#define REG_OUTPUT       0x05   /* nivel de cada salida */
#define REG_HIGH_Z       0x07   /* 1 = salida en alta impedancia */
#define REG_PULL_ENABLE  0x0B
#define REG_PULL_SELECT  0x0D   /* 1 = pull-up, 0 = pull-down */
#define REG_INPUT        0x0F

static int write_u8(fxl6408_t *dev, uint8_t reg, uint8_t value) {
    return sensor_bus_write_u8(dev->bus, dev->addr, reg, value);
}

int fxl6408_init(fxl6408_t *dev, const sensor_bus_t *bus, uint8_t addr) {
    if (dev == 0 || bus == 0) return SENSOR_ERR_ARG;
    dev->bus = bus;
    dev->addr = addr;
    uint8_t id = 0;
    int err = sensor_bus_read_u8(bus, addr, REG_DEVICE_ID, &id);
    if (err != SENSOR_OK) return err;
    if ((id & 0xE0) != 0xA0) return SENSOR_ERR_ID;
    /* SW_RST: todos los registros a su valor de encendido (entradas, salidas en alta
     * impedancia, pull-down activado). */
    err = write_u8(dev, REG_DEVICE_ID, 0x01);
    if (err != SENSOR_OK) return err;
    dev->direction = 0x00;
    dev->output = 0x00;
    dev->high_z = 0xFF;
    return SENSOR_OK;
}

int fxl6408_set(fxl6408_t *dev, uint8_t pin, uint8_t level) {
    if (pin > 7) return SENSOR_ERR_ARG;
    uint8_t bit = (uint8_t)(1u << pin);
    dev->output = level ? (uint8_t)(dev->output | bit) : (uint8_t)(dev->output & ~bit);
    return write_u8(dev, REG_OUTPUT, dev->output);
}

int fxl6408_output(fxl6408_t *dev, uint8_t pin, uint8_t level) {
    if (pin > 7) return SENSOR_ERR_ARG;
    uint8_t bit = (uint8_t)(1u << pin);
    /* Primero el nivel, después la dirección: así el pin no pasa por un nivel equivocado. */
    int err = fxl6408_set(dev, pin, level);
    dev->high_z = (uint8_t)(dev->high_z & ~bit);
    if (err == SENSOR_OK) err = write_u8(dev, REG_HIGH_Z, dev->high_z);
    dev->direction = (uint8_t)(dev->direction | bit);
    if (err == SENSOR_OK) err = write_u8(dev, REG_DIRECTION, dev->direction);
    return err;
}

int fxl6408_input(fxl6408_t *dev, uint8_t pin, uint8_t pull) {
    if (pin > 7 || pull > 2) return SENSOR_ERR_ARG;
    uint8_t bit = (uint8_t)(1u << pin);
    dev->direction = (uint8_t)(dev->direction & ~bit);
    int err = write_u8(dev, REG_DIRECTION, dev->direction);
    uint8_t enable = 0, select = 0;
    if (err == SENSOR_OK) err = sensor_bus_read_u8(dev->bus, dev->addr, REG_PULL_ENABLE, &enable);
    if (err == SENSOR_OK) err = sensor_bus_read_u8(dev->bus, dev->addr, REG_PULL_SELECT, &select);
    if (err != SENSOR_OK) return err;
    enable = pull ? (uint8_t)(enable | bit) : (uint8_t)(enable & ~bit);
    select = pull == 2 ? (uint8_t)(select | bit) : (uint8_t)(select & ~bit);
    err = write_u8(dev, REG_PULL_SELECT, select);
    if (err == SENSOR_OK) err = write_u8(dev, REG_PULL_ENABLE, enable);
    return err;
}

int fxl6408_get(fxl6408_t *dev, uint8_t pin, uint8_t *level) {
    if (pin > 7) return SENSOR_ERR_ARG;
    uint8_t in = 0;
    int err = sensor_bus_read_u8(dev->bus, dev->addr, REG_INPUT, &in);
    if (err == SENSOR_OK) *level = (uint8_t)((in >> pin) & 1u);
    return err;
}
