/*
 * Comando «tiempos»: cuánto tarda de verdad cada paso de los sensores (para que la simulación
 * de FirmLab se comporte como el chip, no al instante). Cada medición se repite N veces y se
 * imprime una línea por repetición:
 *
 *   DIAG t sensor=<s> paso=<p> i=<n> us=<µs desde la orden> [extra=…]
 *
 * Se mide sondeando el registro con el bus a 400 kHz (una lectura de 1 byte tarda ~60–80 µs),
 * así que cada tiempo tiene esa resolución. Solo se usan registros documentados; el BME688
 * mide con el calefactor como en la captura (300 °C, 100 ms) y sin calefactor.
 */
#include <stdio.h>
#include <string.h>
#include "bmi270_config_file.h"
#include "bme688.h"
#include "esp_rom_sys.h"
#include "esp_timer.h"
#include "firmlab_i2c.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "tiempos.h"

#define N 10
#define TOPE_US 600000

static const sensor_bus_t *B;

static int64_t ahora(void) { return esp_timer_get_time(); }

static int leer(uint8_t a, uint8_t reg, uint8_t *d, size_t n) { return B->read(B->ctx, a, reg, d, n); }
static int escribir(uint8_t a, uint8_t reg, uint8_t v) { return sensor_bus_write_u8(B, a, reg, v); }

/* BMM350: dos bytes de relleno antes de cada lectura por I²C. */
static int leer_mag(uint8_t a, uint8_t reg, uint8_t *d, size_t n) {
    uint8_t b[16] = { 0 };
    if (n > 14) return SENSOR_ERR_ARG;
    int e = leer(a, reg, b, n + 2);
    memcpy(d, b + 2, n);
    return e;
}

typedef int (*lector_t)(uint8_t, uint8_t, uint8_t *, size_t);

/* Sondea un registro hasta que (valor & mascara) == esperado y la lectura no falla.
 * Devuelve los µs desde t0, o -1 si se pasa del tope; cuenta los errores de bus. */
static int64_t esperar(lector_t f, uint8_t a, uint8_t reg, uint8_t mascara, uint8_t esperado, int64_t t0,
                       int *errores, uint8_t *ultimo) {
    uint8_t v = 0;
    *errores = 0;
    for (;;) {
        int64_t t = ahora();
        if (t - t0 > TOPE_US) { if (ultimo) *ultimo = v; return -1; }
        if (f(a, reg, &v, 1) == SENSOR_OK) {
            if ((v & mascara) == esperado) { if (ultimo) *ultimo = v; return ahora() - t0; }
        } else {
            (*errores)++;
        }
        esp_rom_delay_us(20);
    }
}

static uint8_t buscar(uint8_t a0, uint8_t a1, lector_t f, uint8_t reg, uint8_t id) {
    uint8_t v = 0;
    if (f(a0, reg, &v, 1) == SENSOR_OK && v == id) return a0;
    if (f(a1, reg, &v, 1) == SENSOR_OK && v == id) return a1;
    return 0;
}

/* ---------- BMI270 ---------- */

static void bmi270(void) {
    uint8_t a = buscar(0x68, 0x69, leer, 0x00, 0x24);
    if (!a) { printf("DIAG t sensor=bmi270 error=no_esta\n"); return; }
    for (int i = 0; i < N; i++) {
        int err = 0;
        uint8_t v = 0;
        escribir(a, 0x7E, 0xB6);                         /* reinicio por software */
        int64_t t0 = ahora();
        int64_t us = esperar(leer, a, 0x00, 0xFF, 0x24, t0, &err, NULL);
        printf("DIAG t sensor=bmi270 paso=reinicio_a_chip_id i=%d us=%lld errores_bus=%d\n", i, us, err);

        escribir(a, 0x7C, 0x00);                         /* sin ahorro avanzado */
        esp_rom_delay_us(1000);
        escribir(a, 0x59, 0x00);
        int64_t tc = ahora();
        uint8_t buf[64];
        for (uint16_t off = 0; off < BMI270_CONFIG_SIZE; off += sizeof buf) {
            uint16_t w = off / 2;
            uint8_t ad[2] = { (uint8_t)(w & 0x0F), (uint8_t)(w >> 4) };
            B->write(B->ctx, a, 0x5B, ad, 2);
            BMI270_CONFIG_READ(buf, off, sizeof buf);
            B->write(B->ctx, a, 0x5E, buf, sizeof buf);
        }
        int64_t carga = ahora() - tc;
        escribir(a, 0x59, 0x01);
        t0 = ahora();
        us = esperar(leer, a, 0x21, 0x0F, 0x01, t0, &err, &v);
        printf("DIAG t sensor=bmi270 paso=init_ctrl_a_init_ok i=%d us=%lld errores_bus=%d estado=0x%02X carga_us=%lld\n",
               i, us, err, v, carga);

        /* 100 Hz, ±8 g, ±500 dps, rendimiento; acc + giro + temperatura encendidos. */
        escribir(a, 0x40, 0xA8);
        escribir(a, 0x41, 0x02);
        escribir(a, 0x42, 0xA8);
        escribir(a, 0x43, 0x02);
        escribir(a, 0x7D, 0x0E);
        t0 = ahora();
        int64_t t_acc = -1, t_gyr = -1, t_gyr_dato = -1;
        while (ahora() - t0 < TOPE_US && (t_acc < 0 || t_gyr < 0 || t_gyr_dato < 0)) {
            uint8_t st = 0, d[12] = { 0 };
            if (leer(a, 0x03, &st, 1) == SENSOR_OK) {
                int64_t t = ahora() - t0;
                if (t_acc < 0 && (st & 0x80)) t_acc = t;
                if (t_gyr < 0 && (st & 0x40)) t_gyr = t;
                if (t_gyr >= 0 && t_gyr_dato < 0 && leer(a, 0x12, d, 6) == SENSOR_OK &&
                    (d[0] | d[1] | d[2] | d[3] | d[4] | d[5]))
                    t_gyr_dato = ahora() - t0;
            }
            esp_rom_delay_us(100);
        }
        printf("DIAG t sensor=bmi270 paso=encendido_a_drdy i=%d us_acc=%lld us_gyr=%lld us_giro_distinto_de_0=%lld\n",
               i, t_acc, t_gyr, t_gyr_dato);

        /* ¿DRDY se borra al leer los datos? y el período entre datos nuevos. */
        int borra = -1;
        int64_t t_prev = -1, suma = 0;
        int n = 0;
        t0 = ahora();
        while (ahora() - t0 < 400000 && n < 20) {
            uint8_t st = 0, d[12];
            if (leer(a, 0x03, &st, 1) == SENSOR_OK && (st & 0x80)) {
                int64_t t = ahora();
                leer(a, 0x0C, d, 12);
                uint8_t st2 = 0xFF;
                leer(a, 0x03, &st2, 1);
                if (borra < 0) borra = !(st2 & 0x80);
                if (t_prev >= 0) { suma += t - t_prev; n++; }
                t_prev = t;
            }
            esp_rom_delay_us(100);
        }
        printf("DIAG t sensor=bmi270 paso=periodo_drdy i=%d us=%lld drdy_se_borra_al_leer=%d\n", i, n ? suma / n : -1, borra);
    }
}

/* ---------- BMM350 ---------- */

static void bmm350(void) {
    uint8_t a = buscar(0x14, 0x15, leer_mag, 0x00, 0x33);
    if (!a) { printf("DIAG t sensor=bmm350 error=no_esta\n"); return; }
    for (int i = 0; i < N; i++) {
        int err = 0;
        uint8_t v = 0;
        escribir(a, 0x7E, 0xB6);
        int64_t t0 = ahora();
        int64_t us = esperar(leer_mag, a, 0x00, 0xFF, 0x33, t0, &err, NULL);
        printf("DIAG t sensor=bmm350 paso=reinicio_a_chip_id i=%d us=%lld errores_bus=%d\n", i, us, err);

        escribir(a, 0x50, 0x20 | 0x0D);                  /* leer la palabra 0x0D de la OTP */
        t0 = ahora();
        us = esperar(leer_mag, a, 0x55, 0x01, 0x01, t0, &err, &v);
        printf("DIAG t sensor=bmm350 paso=otp_palabra i=%d us=%lld errores_bus=%d estado=0x%02X\n", i, us, err, v);
        escribir(a, 0x50, 0x80);                         /* apaga la OTP */

        /* PMU: reinicio de bit (0x07) y de flux guide (0x05); PMU_CMD_STATUS_0 0x07, bit 0 ocupado. */
        static const struct { uint8_t cmd; const char *n; } pmu[] = { { 0x07, "bit_reset" }, { 0x05, "flux_guide_reset" } };
        for (int k = 0; k < 2; k++) {
            escribir(a, 0x06, pmu[k].cmd);
            t0 = ahora();
            us = esperar(leer_mag, a, 0x07, 0x01, 0x00, t0, &err, &v);
            printf("DIAG t sensor=bmm350 paso=%s i=%d us=%lld errores_bus=%d estado=0x%02X\n", pmu[k].n, i, us, err, v);
        }

        /* 100 Hz sin promedio, ejes encendidos, aviso de dato en INT_STATUS, modo normal. */
        escribir(a, 0x04, 0x04);
        escribir(a, 0x06, 0x02);
        esp_rom_delay_us(1000);
        escribir(a, 0x05, 0x07);
        escribir(a, 0x2E, 0x88);
        escribir(a, 0x06, 0x01);
        t0 = ahora();
        us = esperar(leer_mag, a, 0x30, 0x04, 0x04, t0, &err, &v);
        printf("DIAG t sensor=bmm350 paso=normal_a_drdy i=%d us=%lld errores_bus=%d\n", i, us, err);

        int64_t t_prev = -1, suma = 0;
        int n = 0, borra = -1;
        t0 = ahora();
        while (ahora() - t0 < 400000 && n < 20) {
            uint8_t st = 0, d[12];
            if (leer_mag(a, 0x30, &st, 1) == SENSOR_OK && (st & 0x04)) {
                int64_t t = ahora();
                leer_mag(a, 0x31, d, 12);
                uint8_t st2 = 0xFF;
                leer_mag(a, 0x30, &st2, 1);
                if (borra < 0) borra = !(st2 & 0x04);
                if (t_prev >= 0) { suma += t - t_prev; n++; }
                t_prev = t;
            }
            esp_rom_delay_us(100);
        }
        printf("DIAG t sensor=bmm350 paso=periodo_drdy i=%d us=%lld drdy_se_borra_al_leer=%d\n", i, n ? suma / n : -1, borra);
    }
    escribir(a, 0x06, 0x00);   /* suspendido */
}

/* ---------- BME688 ---------- */

static void bme688(void) {
    uint8_t a = buscar(0x76, 0x77, leer, 0xD0, 0x61);
    if (!a) { printf("DIAG t sensor=bme688 error=no_esta\n"); return; }
    for (int i = 0; i < N; i++) {
        int err = 0;
        escribir(a, 0xE0, 0xB6);
        int64_t t0 = ahora();
        int64_t us = esperar(leer, a, 0xD0, 0xFF, 0x61, t0, &err, NULL);
        printf("DIAG t sensor=bme688 paso=reinicio_a_chip_id i=%d us=%lld errores_bus=%d\n", i, us, err);
    }
    /* Con calefactor (como la captura) y sin él; la primera medición tras el init, aparte. */
    for (int conf = 0; conf < 2; conf++) {
        bme688_t dev;
        bme688_settings_t s = { .os_temp = 2, .os_press = 4, .os_hum = 1,
                                .heater_temp_c = conf == 0 ? 300 : 0, .heater_ms = conf == 0 ? 100 : 0 };
        if (bme688_init(&dev, B, a, &s) != SENSOR_OK) { printf("DIAG t sensor=bme688 error=init\n"); return; }
        if (conf == 1) escribir(a, 0x71, 0x00);          /* run_gas = 0 */
        const uint8_t meas = (uint8_t)(2 << 5 | 3 << 2 | 1);   /* os_t ×2, os_p ×4, forzado */
        for (int i = 0; i < N; i++) {
            int e = 0;
            uint8_t v = 0, g[2] = { 0 };
            escribir(a, 0x74, meas);
            int64_t t0 = ahora();
            int64_t us = esperar(leer, a, 0x1D, 0x80, 0x80, t0, &e, &v);
            leer(a, 0x2C, g, 2);
            printf("DIAG t sensor=bme688 paso=forzado_a_new_data calefactor=%d i=%d us=%lld gas_valido=%d calor_estable=%d\n",
                   conf == 0 ? 300 : 0, i, us, (g[1] >> 5) & 1, (g[1] >> 4) & 1);
            vTaskDelay(pdMS_TO_TICKS(50));
        }
    }
}

void cmd_tiempos(firmlab_i2c_t *i2c, sensor_bus_t *bus, uint32_t hz_normal, bool pullups) {
    firmlab_i2c_config_t c = { .port = 0, .scl_io = PLACA_I2C_SCL, .sda_io = PLACA_I2C_SDA,
                               .freq_hz = 400000, .internal_pullups = pullups };
    firmlab_i2c_deinit(i2c);
    firmlab_i2c_init(i2c, &c);
    firmlab_i2c_sensor_bus(i2c, bus);
    B = bus;
    printf("DIAG t inicio i2c_hz=400000 repeticiones=%d\n", N);
    bmi270();
    fflush(stdout);
    bmm350();
    fflush(stdout);
    bme688();
    c.freq_hz = hz_normal;
    firmlab_i2c_deinit(i2c);
    firmlab_i2c_init(i2c, &c);
    firmlab_i2c_sensor_bus(i2c, bus);
    printf("DIAG t fin\n");
}

/* BMM350: qué hace el chip con un comando de PMU que llega mientras está ocupado con otro.
 * Escribe c1 en PMU_CMD, espera espera_us y escribe c2; sondea PMU_CMD_STATUS_0 (0x07) cada ~50 µs
 * hasta que el bit 0 (ocupado) quede en 0 durante 2 ms, y anota cada cambio del registro.
 *   ocupado total ≈ t(c1)              → c2 se perdió
 *   ≈ t(c1) + t(c2)                     → c2 se encoló y corrió después
 *   ≈ espera + t(c2)                    → c2 cortó a c1 y corrió
 * Al final deja el chip suspendido (PMU_CMD 0x00). Solo registros del BMM350, a 400 kHz. */
void cmd_bmm_pmu(firmlab_i2c_t *i2c, sensor_bus_t *bus, uint32_t hz_normal, bool pullups, int c1, int c2, int espera_us) {
    firmlab_i2c_config_t c = { .port = 0, .scl_io = PLACA_I2C_SCL, .sda_io = PLACA_I2C_SDA,
                               .freq_hz = 400000, .internal_pullups = pullups };
    firmlab_i2c_deinit(i2c);
    firmlab_i2c_init(i2c, &c);
    firmlab_i2c_sensor_bus(i2c, bus);
    B = bus;
    uint8_t a = buscar(0x14, 0x15, leer_mag, 0x00, 0x33);
    if (!a) { printf("DIAG pmu error=no_esta\n"); goto fin; }
    escribir(a, 0x06, 0x00);                    /* suspendido: punto de partida igual en cada prueba */
    esp_rom_delay_us(5000);
    uint8_t v = 0, previo = 0xFF;
    int64_t t0 = ahora();
    int e1 = escribir(a, 0x06, (uint8_t)c1);
    while (ahora() - t0 < espera_us) {
        if (leer_mag(a, 0x07, &v, 1) == SENSOR_OK && v != previo) {
            printf("DIAG pmu t_us=%lld estado=0x%02X\n", ahora() - t0, v); previo = v;
        }
        esp_rom_delay_us(50);
    }
    int64_t t2 = ahora() - t0;
    int e2 = escribir(a, 0x06, (uint8_t)c2);
    int64_t libre_desde = -1, ultimo_ocupado = 0;
    while (ahora() - t0 < 100000) {
        int64_t t = ahora() - t0;
        if (leer_mag(a, 0x07, &v, 1) != SENSOR_OK) { esp_rom_delay_us(50); continue; }
        if (v != previo) { printf("DIAG pmu t_us=%lld estado=0x%02X\n", t, v); previo = v; }
        if (v & 0x01) { ultimo_ocupado = t; libre_desde = -1; }
        else if (libre_desde < 0) libre_desde = t;
        else if (t - libre_desde > 2000) break;
        esp_rom_delay_us(50);
    }
    printf("DIAG pmu c1=0x%02X c2=0x%02X espera_us=%d c2_en_us=%lld ocupado_hasta_us=%lld err=%d,%d\n",
           c1, c2, espera_us, t2, ultimo_ocupado, e1, e2);
    escribir(a, 0x06, 0x00);
fin:
    c.freq_hz = hz_normal;
    firmlab_i2c_deinit(i2c);
    firmlab_i2c_init(i2c, &c);
    firmlab_i2c_sensor_bus(i2c, bus);
}
