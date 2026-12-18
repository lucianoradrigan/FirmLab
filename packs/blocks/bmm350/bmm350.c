/*
 * bmm350.c: ver bmm350.h. Bloque bmm350 (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include "bmm350.h"

/* Mapa de registros (hoja de datos BST-BMM350-DS001, "Register map"). */
#define REG_CHIP_ID          0x00
#define REG_PMU_CMD_AGGR_SET 0x04   /* bits 3:0 ODR, bits 5:4 promedio */
#define REG_PMU_CMD_AXIS_EN  0x05
#define REG_PMU_CMD          0x06
#define REG_PMU_CMD_STATUS_0 0x07   /* bit 0: el PMU todavía ejecuta un comando */
#define REG_INT_CTRL         0x2E
#define REG_INT_STATUS       0x30   /* bit 2 drdy_data_reg; 0x31..0x3C siguen: X, Y, Z, T */
#define REG_OTP_CMD          0x50
#define REG_OTP_DATA_MSB     0x52
#define REG_OTP_STATUS       0x55   /* bit 0 cmd_done */
#define REG_CMD              0x7E

#define PMU_NORMAL   0x01
#define PMU_UPD_OAE  0x02   /* aplica la ODR y el promedio nuevos */
#define PMU_FGR      0x05   /* flux guide reset */
#define PMU_BR       0x07   /* bit reset */
#define OTP_READ     0x20   /* OTP_CMD = 0x20 | palabra */
#define OTP_POWER_OFF 0x80
#define DRDY         0x04

/* Lee `len` bytes saltando los dos de relleno que el BMM350 antepone en I²C. */
static int read_regs(const bmm350_t *dev, uint8_t reg, uint8_t *data, uint8_t len) {
    uint8_t buf[2 + 13];
    if (len > 13) return SENSOR_ERR_ARG;
    int err = dev->bus->read(dev->bus->ctx, dev->addr, reg, buf, (size_t)len + 2);
    if (err != SENSOR_OK) return err;
    for (uint8_t i = 0; i < len; i++) data[i] = buf[2 + i];
    return SENSOR_OK;
}

/* Un número de `bits` bits en complemento a dos → con signo. */
static int32_t fix_sign(uint32_t value, uint8_t bits) {
    int32_t half = (int32_t)1 << (bits - 1);
    int32_t v = (int32_t)value;
    return v >= half ? v - 2 * half : v;
}

static int read_otp(bmm350_t *dev, uint16_t otp[32]) {
    for (uint8_t word = 0; word < 32; word++) {
        int err = sensor_bus_write_u8(dev->bus, dev->addr, REG_OTP_CMD, (uint8_t)(OTP_READ | word));
        if (err != SENSOR_OK) return err;
        uint8_t status = 0;
        for (uint8_t tries = 0; tries < 10; tries++) {
            dev->bus->delay_ms(dev->bus->ctx, 1);
            err = read_regs(dev, REG_OTP_STATUS, &status, 1);
            if (err != SENSOR_OK) return err;
            if (status & 0x01) break;
        }
        if (!(status & 0x01)) return SENSOR_ERR_TIMEOUT;
        uint8_t d[2];
        err = read_regs(dev, REG_OTP_DATA_MSB, d, 2);
        if (err != SENSOR_OK) return err;
        otp[word] = (uint16_t)((uint16_t)d[0] << 8 | d[1]);
    }
    return SENSOR_OK;
}

/* Los coeficientes de la OTP, como los calcula la API de Bosch (update_mag_off_sens). */
static void apply_otp(bmm350_t *dev, const uint16_t *otp) {
    uint16_t off_x = otp[0x0E] & 0x0FFF;
    uint16_t off_y = (uint16_t)(((otp[0x0E] & 0xF000) >> 4) + (otp[0x0F] & 0x00FF));
    uint16_t off_z = (uint16_t)((otp[0x0F] & 0x0F00) + (otp[0x10] & 0x00FF));
    dev->offset[0] = (float)fix_sign(off_x, 12);
    dev->offset[1] = (float)fix_sign(off_y, 12);
    dev->offset[2] = (float)fix_sign(off_z, 12);
    dev->offset[3] = (float)fix_sign(otp[0x0D] & 0x00FF, 8) / 5.0f;

    dev->sens[0] = (float)fix_sign((otp[0x10] & 0xFF00) >> 8, 8) / 256.0f;
    dev->sens[1] = (float)fix_sign(otp[0x11] & 0x00FF, 8) / 256.0f + 0.01f;
    dev->sens[2] = (float)fix_sign((otp[0x11] & 0xFF00) >> 8, 8) / 256.0f;
    dev->sens[3] = (float)fix_sign((otp[0x0D] & 0xFF00) >> 8, 8) / 512.0f;

    for (uint8_t i = 0; i < 3; i++) {
        dev->tco[i] = (float)fix_sign(otp[0x12 + i] & 0x00FF, 8) / 32.0f;
        dev->tcs[i] = (float)fix_sign((otp[0x12 + i] & 0xFF00) >> 8, 8) / 16384.0f;
    }
    dev->tcs[2] -= 0.0001f;
    dev->dut_t0 = (float)fix_sign(otp[0x18], 16) / 512.0f + 23.0f;

    dev->cross[0] = (float)fix_sign(otp[0x15] & 0x00FF, 8) / 800.0f;         /* xy */
    dev->cross[1] = (float)fix_sign((otp[0x15] & 0xFF00) >> 8, 8) / 800.0f;  /* yx */
    dev->cross[2] = (float)fix_sign(otp[0x16] & 0x00FF, 8) / 800.0f;         /* zx */
    dev->cross[3] = (float)fix_sign((otp[0x16] & 0xFF00) >> 8, 8) / 800.0f;  /* zy */
}

static int odr_code(uint32_t mhz, uint8_t *code) {
    static const uint32_t table[] = {400000, 200000, 100000, 50000, 25000, 12500, 6250, 3125, 1562};
    for (uint8_t i = 0; i < 9; i++) {
        if (table[i] == mhz) {
            *code = (uint8_t)(0x02 + i);
            return SENSOR_OK;
        }
    }
    return SENSOR_ERR_ARG;
}

/* Etapa 21.5: espera a que el PMU termine su comando. En la placa, un comando que llega con el PMU
 * ocupado se pierde (no se encola): el reinicio de bit tardó ~12 ms y el flux guide reset ~16,5, más
 * que las esperas fijas de antes en algunos casos. Sondea con esperas de 1 ms, hasta `intentos`. */
static int wait_pmu(const bmm350_t *dev, int intentos) {
    for (int i = 0;; i++) {
        uint8_t status = 0;
        int err = read_regs(dev, REG_PMU_CMD_STATUS_0, &status, 1);
        if (err != SENSOR_OK) return err;
        if (!(status & 0x01)) return SENSOR_OK;
        if (i >= intentos) return SENSOR_ERR_TIMEOUT;
        dev->bus->delay_ms(dev->bus->ctx, 1);
    }
}

int bmm350_init(bmm350_t *dev, const sensor_bus_t *bus, uint8_t addr, uint32_t odr_mhz, uint8_t average) {
    if (dev == 0 || bus == 0) return SENSOR_ERR_ARG;
    uint8_t odr = 0;
    if (odr_code(odr_mhz, &odr) != SENSOR_OK) return SENSOR_ERR_ARG;
    uint8_t avg = average == 1 ? 0 : average == 2 ? 1 : average == 4 ? 2 : average == 8 ? 3 : 0xFF;
    if (avg == 0xFF) return SENSOR_ERR_ARG;
    /* Combinaciones que el chip no alcanza a promediar a tiempo (tabla de ODR y promedio). */
    if ((odr_mhz == 400000 && avg > 1) || (odr_mhz == 200000 && avg > 2)) return SENSOR_ERR_ARG;
    dev->bus = bus;
    dev->addr = addr;

    int err = sensor_bus_write_u8(bus, addr, REG_CMD, 0xB6);  /* reinicio por software */
    if (err != SENSOR_OK) return err;
    bus->delay_ms(bus->ctx, 24);

    uint8_t id = 0;
    err = read_regs(dev, REG_CHIP_ID, &id, 1);
    if (err != SENSOR_OK) return err;
    if (id != BMM350_CHIP_ID) return SENSOR_ERR_ID;

    uint16_t otp[32];
    err = read_otp(dev, otp);
    if (err != SENSOR_OK) return err;
    apply_otp(dev, otp);
    err = sensor_bus_write_u8(bus, addr, REG_OTP_CMD, OTP_POWER_OFF);
    if (err != SENSOR_OK) return err;

    /* Reinicio magnético (bit reset y flux guide reset): borra la magnetización que dejó un
     * campo fuerte. La API de Bosch lo hace al arrancar. */
    err = sensor_bus_write_u8(bus, addr, REG_PMU_CMD, PMU_BR);
    if (err == SENSOR_OK) err = wait_pmu(dev, 50);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_PMU_CMD, PMU_FGR);
    if (err == SENSOR_OK) err = wait_pmu(dev, 50);

    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_PMU_CMD_AGGR_SET, (uint8_t)(avg << 4 | odr));
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_PMU_CMD, PMU_UPD_OAE);
    if (err == SENSOR_OK) err = wait_pmu(dev, 50);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_PMU_CMD_AXIS_EN, 0x07);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_PMU_CMD, PMU_NORMAL);
    bus->delay_ms(bus->ctx, 38);
    /* Aviso de dato listo en INT_STATUS (bit 7 del INT_CTRL) y salida INT activa (bit 3). */
    if (err == SENSOR_OK) err = sensor_bus_write_u8(bus, addr, REG_INT_CTRL, 0x88);
    return err;
}

int bmm350_read(bmm350_t *dev, bmm350_reading_t *out) {
    /* INT_STATUS y los 12 bytes de datos en una sola lectura. */
    uint8_t d[13];
    int err = read_regs(dev, REG_INT_STATUS, d, 13);
    if (err != SENSOR_OK) return err;
    if (!(d[0] & DRDY)) return SENSOR_ERR_NOT_READY;

    float v[4];
    for (uint8_t i = 0; i < 4; i++) {
        uint32_t raw = (uint32_t)d[1 + 3 * i] | (uint32_t)d[2 + 3 * i] << 8 | (uint32_t)d[3 + 3 * i] << 16;
        v[i] = (float)fix_sign(raw, 24);
    }
    /* Cuentas → µT y °C con las ganancias nominales del chip (API de Bosch,
     * update_default_coefiecents: sensibilidad, ganancia del amplificador, ADC y tabla). */
    const float scale = 1000000.0f / 1048576.0f;
    const float common = (1.0f / 1.5f) * 0.714607238769531f;
    v[0] *= scale / (14.55f * 19.46f * common);
    v[1] *= scale / (14.55f * 19.46f * common);
    v[2] *= scale / (9.0f * 31.0f * common);
    v[3] = v[3] / (0.00204f * common * 1048576.0f) - 25.49f;

    /* Compensación: sensibilidad, offset y deriva con la temperatura, eje por eje. */
    for (uint8_t i = 0; i < 3; i++) {
        v[i] *= 1.0f + dev->sens[i];
        v[i] += dev->offset[i];
        v[i] += dev->tco[i] * (v[3] - dev->dut_t0);
        v[i] /= 1.0f + dev->tcs[i] * (v[3] - dev->dut_t0);
    }
    /* Acople entre ejes: un poco de X se cuela en Y y viceversa. */
    const float den = 1.0f - dev->cross[1] * dev->cross[0];
    out->mag_ut[0] = (v[0] - dev->cross[0] * v[1]) / den;
    out->mag_ut[1] = (v[1] - dev->cross[1] * v[0]) / den;
    out->mag_ut[2] = v[2] + (v[0] * (dev->cross[1] * dev->cross[3] - dev->cross[2]) -
                             v[1] * (dev->cross[3] - dev->cross[0] * dev->cross[2])) / den;
    out->temperature_c = (1.0f + dev->sens[3]) * v[3] + dev->offset[3];
    return SENSOR_OK;
}
