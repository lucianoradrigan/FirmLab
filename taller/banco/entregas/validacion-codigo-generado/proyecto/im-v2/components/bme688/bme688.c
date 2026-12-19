/*
 * bme688.c: ver bme688.h. Bloque bme688 (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 * Fórmulas enteras de la hoja de datos BST-BME688-DS000; calc_res_heat y calc_gas_wait siguen
 * la API BME68x de Bosch (BSD-3-Clause), como hacía el original.
 */
#include "bme688.h"

/* Mapa de registros (hoja de datos §5.2, tabla 26). */
#define REG_RES_HEAT_VAL   0x00
#define REG_RES_HEAT_RANGE 0x02
#define REG_MEAS_STATUS_0  0x1D   /* bit 7 new_data_0, bit 6 gas_measuring, bit 5 measuring */
#define REG_PRESS_MSB      0x1F   /* 0x1F..0x2D: el resultado completo del campo 0 */
#define REG_RES_HEAT_0     0x5A
#define REG_GAS_WAIT_0     0x64
#define REG_CTRL_GAS_1     0x71   /* bit 5 run_gas, bits 3:0 nb_conv (perfil de calefactor) */
#define REG_CTRL_HUM       0x72   /* bits 2:0 osrs_h */
#define REG_CTRL_MEAS      0x74   /* bits 7:5 osrs_t, 4:2 osrs_p, 1:0 modo */
#define REG_CONFIG         0x75   /* bits 4:2 filtro IIR */
#define REG_CHIP_ID        0xD0
#define REG_RESET          0xE0
#define REG_COEFF_1        0x8A   /* 0x8A..0xA0: 23 bytes de calibración de T y P */
#define REG_COEFF_2        0xE1   /* 0xE1..0xEE: 14 bytes de calibración de H, T1 y gas */

#define SOFT_RESET_CMD     0xB6
#define MODE_FORCED        0x01
#define NEW_DATA           0x80

/* 1, 2, 4, 8, 16 → el código de 3 bits del registro (§5.3.2): 1→1, 2→2, 4→3, 8→4, 16→5. */
static uint8_t os_code(uint8_t samples) {
    uint8_t code = 1;
    while (samples > 1 && code < 5) {
        samples >>= 1;
        code++;
    }
    return code;
}

static int read_calibration(bme688_t *dev) {
    uint8_t c1[23];
    uint8_t c2[14];
    uint8_t heat[3];
    int err = dev->bus->read(dev->bus->ctx, dev->addr, REG_COEFF_1, c1, sizeof c1);
    if (err == SENSOR_OK) err = dev->bus->read(dev->bus->ctx, dev->addr, REG_COEFF_2, c2, sizeof c2);
    if (err == SENSOR_OK) err = dev->bus->read(dev->bus->ctx, dev->addr, REG_RES_HEAT_VAL, heat, sizeof heat);
    if (err != SENSOR_OK) return err;

    /* c1[i] es el registro 0x8A + i; c2[i] es 0xE1 + i (tabla de calibración de la hoja de datos). */
    bme688_calib_t *k = &dev->cal;
    k->par_t2 = (int16_t)((uint16_t)c1[1] << 8 | c1[0]);           /* 0x8B:0x8A */
    k->par_t3 = (int8_t)c1[2];                                       /* 0x8C */
    k->par_p1 = (uint16_t)((uint16_t)c1[5] << 8 | c1[4]);           /* 0x8F:0x8E */
    k->par_p2 = (int16_t)((uint16_t)c1[7] << 8 | c1[6]);            /* 0x91:0x90 */
    k->par_p3 = (int8_t)c1[8];                                       /* 0x92 */
    k->par_p4 = (int16_t)((uint16_t)c1[11] << 8 | c1[10]);          /* 0x95:0x94 */
    k->par_p5 = (int16_t)((uint16_t)c1[13] << 8 | c1[12]);          /* 0x97:0x96 */
    k->par_p7 = (int8_t)c1[14];                                      /* 0x98 */
    k->par_p6 = (int8_t)c1[15];                                      /* 0x99 */
    k->par_p8 = (int16_t)((uint16_t)c1[19] << 8 | c1[18]);          /* 0x9D:0x9C */
    k->par_p9 = (int16_t)((uint16_t)c1[21] << 8 | c1[20]);          /* 0x9F:0x9E */
    k->par_p10 = c1[22];                                             /* 0xA0 */
    /* La humedad comparte un byte: 0xE2 lleva el nibble bajo de H1 y el alto de H2. */
    k->par_h2 = (uint16_t)((uint16_t)c2[0] << 4 | (c2[1] >> 4));    /* 0xE1, 0xE2[7:4] */
    k->par_h1 = (uint16_t)((uint16_t)c2[2] << 4 | (c2[1] & 0x0F));  /* 0xE3, 0xE2[3:0] */
    k->par_h3 = (int8_t)c2[3];                                       /* 0xE4 */
    k->par_h4 = (int8_t)c2[4];                                       /* 0xE5 */
    k->par_h5 = (int8_t)c2[5];                                       /* 0xE6 */
    k->par_h6 = c2[6];                                               /* 0xE7 */
    k->par_h7 = (int8_t)c2[7];                                       /* 0xE8 */
    k->par_t1 = (uint16_t)((uint16_t)c2[9] << 8 | c2[8]);           /* 0xEA:0xE9 */
    k->par_g2 = (int16_t)((uint16_t)c2[11] << 8 | c2[10]);          /* 0xEC:0xEB */
    k->par_g1 = (int8_t)c2[12];                                      /* 0xED */
    k->par_g3 = (int8_t)c2[13];                                      /* 0xEE */
    k->res_heat_val = (int8_t)heat[0];                               /* 0x00 */
    k->res_heat_range = (uint8_t)((heat[2] >> 4) & 0x03);            /* 0x02[5:4] */
    return SENSOR_OK;
}

/* Temperatura (§3.3.1). Deja t_fine, que la presión y la humedad necesitan. */
int16_t bme688_compensate_temperature(bme688_t *dev, uint32_t temp_adc) {
    const bme688_calib_t *k = &dev->cal;
    int64_t var1 = ((int32_t)temp_adc >> 3) - ((int32_t)k->par_t1 << 1);
    int64_t var2 = (var1 * (int32_t)k->par_t2) >> 11;
    int64_t var3 = ((var1 >> 1) * (var1 >> 1)) >> 12;
    var3 = (var3 * ((int32_t)k->par_t3 << 4)) >> 14;
    dev->t_fine = (int32_t)(var2 + var3);
    return (int16_t)(((dev->t_fine * 5) + 128) >> 8);
}

/* Presión (§3.3.2), en Pa. */
uint32_t bme688_compensate_pressure(const bme688_t *dev, uint32_t press_adc) {
    const bme688_calib_t *k = &dev->cal;
    int32_t var1 = (dev->t_fine >> 1) - 64000;
    int32_t var2 = ((((var1 >> 2) * (var1 >> 2)) >> 11) * (int32_t)k->par_p6) >> 2;
    var2 = var2 + ((var1 * (int32_t)k->par_p5) << 1);
    var2 = (var2 >> 2) + ((int32_t)k->par_p4 << 16);
    var1 = (((((var1 >> 2) * (var1 >> 2)) >> 13) * ((int32_t)k->par_p3 << 5)) >> 3) +
           (((int32_t)k->par_p2 * var1) >> 1);
    var1 = var1 >> 18;
    var1 = ((32768 + var1) * (int32_t)k->par_p1) >> 15;
    if (var1 == 0) {
        return 0; /* evita dividir por cero con una calibración vacía */
    }
    uint32_t press = (uint32_t)(1048576L - (int32_t)press_adc);
    press = (uint32_t)((press - (uint32_t)(var2 >> 12)) * (uint32_t)3125);
    if (press >= ((uint32_t)1 << 30)) {
        press = (press / (uint32_t)var1) << 1;
    } else {
        press = (press << 1) / (uint32_t)var1;
    }
    int32_t p = (int32_t)press;
    var1 = ((int32_t)k->par_p9 * (int32_t)(((p >> 3) * (p >> 3)) >> 13)) >> 12;
    var2 = ((int32_t)(p >> 2) * (int32_t)k->par_p8) >> 13;
    int32_t var3 = ((int32_t)(p >> 8) * (int32_t)(p >> 8) * (int32_t)(p >> 8) * (int32_t)k->par_p10) >> 17;
    p = p + ((var1 + var2 + var3 + ((int32_t)k->par_p7 << 7)) >> 4);
    return (uint32_t)p;
}

/* Humedad (§3.3.3), en milésimas de %HR, recortada a 0..100 %. */
uint32_t bme688_compensate_humidity(const bme688_t *dev, uint16_t hum_adc) {
    const bme688_calib_t *k = &dev->cal;
    int32_t temp_scaled = ((dev->t_fine * 5) + 128) >> 8;
    int32_t var1 = (int32_t)hum_adc - ((int32_t)k->par_h1 << 4) -
                   (((temp_scaled * (int32_t)k->par_h3) / 100) >> 1);
    int32_t var2 = ((int32_t)k->par_h2 *
                    (((temp_scaled * (int32_t)k->par_h4) / 100) +
                     (((temp_scaled * ((temp_scaled * (int32_t)k->par_h5) / 100)) >> 6) / 100) +
                     ((int32_t)1 << 14))) >> 10;
    int32_t var3 = var1 * var2;
    int32_t var4 = (int32_t)k->par_h6 << 7;
    var4 = (var4 + ((temp_scaled * (int32_t)k->par_h7) / 100)) >> 4;
    int32_t var5 = ((var3 >> 14) * (var3 >> 14)) >> 10;
    int32_t var6 = (var4 * var5) >> 1;
    int32_t hum = (((var3 + var6) >> 10) * 1000) >> 12;
    if (hum > 100000) hum = 100000;
    if (hum < 0) hum = 0;
    return (uint32_t)hum;
}

/* Resistencia de gas del BME688 (§3.4.1, la fórmula que cambió respecto del BME680). */
uint32_t bme688_gas_resistance(uint16_t gas_adc, uint8_t gas_range) {
    uint32_t var1 = (uint32_t)262144 >> gas_range;
    int32_t var2 = (int32_t)gas_adc - 512;
    var2 *= 3;
    var2 = 4096 + var2;
    /* ×10000, dividir y ×100 en vez de ×1000000: así no desborda 32 bits. */
    uint32_t r = ((uint32_t)10000 * var1) / (uint32_t)var2;
    return r * 100;
}

/* Código del registro res_heat_0 para una temperatura del calefactor (API BME68x de Bosch). */
static uint8_t calc_res_heat(const bme688_calib_t *k, uint16_t temp_c) {
    const int32_t amb_temp = 25;
    if (temp_c > 400) temp_c = 400;
    int32_t var1 = ((amb_temp * k->par_g3) / 1000) * 256;
    /* Los paréntesis importan: dividir por 10 ANTES de multiplicar evita desbordar 32 bits. */
    int32_t var2 = ((int32_t)k->par_g1 + 784) *
                   ((((((int32_t)k->par_g2 + 154009) * (int32_t)temp_c * 5) / 100) + 3276800) / 10);
    int32_t var3 = var1 + (var2 / 2);
    int32_t var4 = var3 / ((int32_t)k->res_heat_range + 4);
    int32_t var5 = (131 * (int32_t)k->res_heat_val) + 65536;
    int32_t res_x100 = ((var4 / var5) - 250) * 34;
    return (uint8_t)((res_x100 + 50) / 100);
}

/* Código del registro gas_wait_0 (API BME68x): 6 bits de valor y 2 de multiplicador ×1, ×4,
 * ×16 o ×64. Así caben hasta 4032 ms en un byte. */
static uint8_t calc_gas_wait(uint16_t ms) {
    uint8_t factor = 0;
    if (ms >= 0xFC0) return 0xFF;
    while (ms > 0x3F) {
        ms >>= 2;
        factor++;
    }
    return (uint8_t)(ms + factor * 64);
}

int bme688_init(bme688_t *dev, const sensor_bus_t *bus, uint8_t addr, const bme688_settings_t *settings) {
    if (dev == 0 || bus == 0 || settings == 0) return SENSOR_ERR_ARG;
    dev->bus = bus;
    dev->addr = addr;
    dev->settings = *settings;
    dev->t_fine = 0;

    uint8_t id = 0;
    int err = sensor_bus_read_u8(bus, addr, REG_CHIP_ID, &id);
    if (err != SENSOR_OK) return err;
    if (id != BME688_CHIP_ID) return SENSOR_ERR_ID;

    /* Reinicio por software (§5.3.1.1): deja todos los registros como al encender. */
    err = sensor_bus_write_u8(bus, addr, REG_RESET, SOFT_RESET_CMD);
    if (err != SENSOR_OK) return err;
    bus->delay_ms(bus->ctx, 10);

    err = read_calibration(dev);
    if (err != SENSOR_OK) return err;

    /* Filtro IIR apagado: en modo forzado cada medición es independiente. */
    err = sensor_bus_write_u8(bus, addr, REG_CONFIG, 0x00);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_CTRL_HUM, os_code(settings->os_hum));
    if (err == SENSOR_OK && settings->heater_temp_c > 0) {
        err = sensor_bus_write_u8(bus, addr, REG_RES_HEAT_0, calc_res_heat(&dev->cal, settings->heater_temp_c));
        if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_GAS_WAIT_0, calc_gas_wait(settings->heater_ms));
        /* run_gas = 1 y perfil 0 del calefactor. */
        if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_CTRL_GAS_1, 0x20);
    }
    return err;
}

int bme688_read(bme688_t *dev, bme688_reading_t *out) {
    const sensor_bus_t *bus = dev->bus;
    const uint8_t meas = (uint8_t)(os_code(dev->settings.os_temp) << 5 | os_code(dev->settings.os_press) << 2);
    /* Modo forzado: una medición y de vuelta a dormir. */
    int err = sensor_bus_write_u8(bus, dev->addr, REG_CTRL_MEAS, meas | MODE_FORCED);
    if (err != SENSOR_OK) return err;

    /* Espera new_data_0 en vez de leer a ciegas: leer antes de tiempo devuelve la medición
     * anterior, un error que no se nota en el monitor serie. Con 1x/1x/1x y gas a 100 ms el
     * chip tarda unos 110 ms; 500 ms de tope sobran. */
    uint8_t status = 0;
    uint16_t waited = 0;
    do {
        bus->delay_ms(bus->ctx, 10);
        waited += 10;
        err = sensor_bus_read_u8(bus, dev->addr, REG_MEAS_STATUS_0, &status);
        if (err != SENSOR_OK) return err;
    } while (!(status & NEW_DATA) && waited < 500);
    if (!(status & NEW_DATA)) return SENSOR_ERR_TIMEOUT;

    /* Un solo bloque 0x1F..0x2D: presión, temperatura, humedad y gas de la MISMA medición. */
    uint8_t d[15];
    err = bus->read(bus->ctx, dev->addr, REG_PRESS_MSB, d, sizeof d);
    if (err != SENSOR_OK) return err;
    uint32_t press_adc = (uint32_t)d[0] << 12 | (uint32_t)d[1] << 4 | (uint32_t)(d[2] >> 4);  /* 0x1F..0x21 */
    uint32_t temp_adc = (uint32_t)d[3] << 12 | (uint32_t)d[4] << 4 | (uint32_t)(d[5] >> 4);   /* 0x22..0x24 */
    uint16_t hum_adc = (uint16_t)((uint16_t)d[6] << 8 | d[7]);                                /* 0x25..0x26 */
    uint16_t gas_adc = (uint16_t)((uint16_t)d[13] << 2 | (d[14] >> 6));                       /* 0x2C..0x2D */
    uint8_t gas_range = d[14] & 0x0F;
    /* gas_valid_r (bit 5) y heat_stab_r (bit 4): el calefactor llegó a temperatura. */
    uint8_t gas_ok = (d[14] & 0x30) == 0x30;

    out->temperature_cc = bme688_compensate_temperature(dev, temp_adc);
    out->pressure_pa = bme688_compensate_pressure(dev, press_adc);
    out->humidity_mpct = bme688_compensate_humidity(dev, hum_adc);
    out->gas_ohm = gas_ok ? bme688_gas_resistance(gas_adc, gas_range) : 0;
    out->gas_valid = gas_ok;
    return SENSOR_OK;
}
