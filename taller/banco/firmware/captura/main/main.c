/*
 * Firmware de captura del banco FirmLab (Parte B.3), para cualquier placa con perfil en placas/.
 *
 * Se compila para una placa con herramientas/compilar.py --firmware captura --placa <id>: los
 * pines del I²C y la consola salen de su perfil (placa_gen.h). Los sensores se buscan en sus dos
 * direcciones posibles; el que no responde queda apagado y INFO lo dice.
 *
 * Lee el BMI270, el BMM350 y el BME688 por I²C y manda por la consola, en CSV, los registros crudos
 * y los valores convertidos de cada muestra, con el tiempo de la placa y un número de secuencia
 * por sensor. Una sola tarea es dueña del bus: atiende los tres sensores cada 1 ms, así que
 * ninguno bloquea a los otros.
 *
 * LÍNEAS QUE ENVÍA (una muestra por línea; t_us = µs desde START, reloj de la placa)
 *   I,seq,t_us,ax,ay,az,gx,gy,gz                       BMI270: int16 crudos de la FIFO (LSB)
 *   M,seq,t_us,rx,ry,rz,rt,x_ut,y_ut,z_ut,t_c           BMM350: 24 bits crudos y compensados
 *   E,seq,t_us,t_adc,p_adc,h_adc,g_adc,g_rango,g_valido,calor_estable,t_cc,p_pa,h_mpct,g_ohm
 *   S,t_us,fifo_max_bytes,fifo_desbordes,i2c_errores   estado, una vez por segundo
 *   # ...      información          OK ...  respuesta a un comando          ERR ...  error
 *
 * COMANDOS (una línea; los parámetros que no se den quedan como estaban)
 *   CFG bmi270 on=1 odr=100 acc=8 gyr=500
 *   CFG bmm350 on=1 odr_mhz=25000 avg=2
 *   CFG bme688 on=1 periodo_ms=1000 calor_c=300 calor_ms=100 os_t=2 os_p=4 os_h=1
 *   CFG i2c hz=100000            (solo detenido)
 *   START / STOP / INFO
 *   CAL bme688 / CAL bmm350      calibración del chip (para la B.4)
 *
 * No imprime la MAC ni ningún identificador único.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "banco_placa.h"
#include "bme688.h"
#include "bmi270.h"
#include "bmm350.h"
#include "esp_timer.h"
#include "firmlab_i2c.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define VERSION "banco-captura-2"

/* ---------- Configuración ---------- */

static struct {
    uint32_t i2c_hz;
    struct { int on; uint16_t odr; uint8_t acc; uint16_t gyr; } imu;
    struct { int on; uint32_t odr_mhz; uint8_t avg; } mag;
    struct { int on; uint32_t periodo_ms; uint16_t calor_c, calor_ms; uint8_t os_t, os_p, os_h; } amb;
} cfg = {
    .i2c_hz = PLACA_I2C_HZ,
    .imu = { 1, 100, 8, 500 },
    .mag = { 1, 25000, 2 },
    .amb = { 1, 1000, 300, 100, 2, 4, 1 },
};

/* ---------- Estado ---------- */

static firmlab_i2c_t s_i2c;
static sensor_bus_t s_bus;
static bool s_bus_ok;
static bool s_corriendo;
static int64_t s_t0;

static bmi270_t s_imu;
static bmm350_t s_mag;
static bme688_t s_amb;
static bool s_imu_ok, s_mag_ok, s_amb_ok;

static uint32_t s_seq_imu, s_seq_mag, s_seq_amb;
static uint32_t s_fifo_max, s_fifo_desbordes, s_i2c_err;
static int64_t s_ult_mag, s_ult_amb, s_ult_estado;
static bool s_amb_midiendo;
static int64_t s_amb_disparo;

/* Registros del BMI270 para la FIFO (hoja de datos BST-BMI270-DS000, mapa de registros). */
#define BMI_FIFO_LENGTH_0  0x24
#define BMI_FIFO_DATA      0x26
#define BMI_FIFO_CONFIG_0  0x48
#define BMI_FIFO_CONFIG_1  0x49
#define BMI_CMD            0x7E
#define BMI_CMD_FIFO_FLUSH 0xB0
#define BMI_FIFO_BYTES     6144
#define BMI_FRAME          12      /* sin encabezado, giro + acelerómetro: 6 + 6 bytes */

/* Registros del BME688 que se usan fuera del bloque. */
#define AMB_MEAS_STATUS_0  0x1D
#define AMB_PRESS_MSB      0x1F
#define AMB_CTRL_MEAS      0x74

static int64_t ahora_us(void) { return esp_timer_get_time() - s_t0; }

/* ---------- Bus ---------- */

static void bus_abrir(void) {
    if (s_bus_ok) firmlab_i2c_deinit(&s_i2c);
    firmlab_i2c_config_t c = { .port = 0, .scl_io = PLACA_I2C_SCL, .sda_io = PLACA_I2C_SDA,
                               .freq_hz = cfg.i2c_hz, .internal_pullups = PLACA_I2C_PULLUPS_INTERNOS };
    s_bus_ok = firmlab_i2c_init(&s_i2c, &c) == ESP_OK;
    firmlab_i2c_sensor_bus(&s_i2c, &s_bus);
    printf("# i2c hz=%lu ok=%d\n", (unsigned long)cfg.i2c_hz, s_bus_ok);
}

/* ---------- BMI270 con FIFO ---------- */

static int imu_iniciar(void) {
    bmi270_settings_t st = { .odr_hz = cfg.imu.odr, .acc_range_g = cfg.imu.acc, .gyr_range_dps = cfg.imu.gyr };
    int err = bmi270_init(&s_imu, &s_bus, BMI270_ADDR_LOW, &st);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bmi270_init(&s_imu, &s_bus, BMI270_ADDR_HIGH, &st);
    if (err != SENSOR_OK) return err;
    /* FIFO sin encabezado, con giro y acelerómetro (bits 7 y 6), sin parar al llenarse. */
    err = sensor_bus_write_u8(&s_bus, s_imu.addr, BMI_FIFO_CONFIG_0, 0x00);
    if (err == SENSOR_OK) err = sensor_bus_write_u8(&s_bus, s_imu.addr, BMI_FIFO_CONFIG_1, 0xC0);
    s_imu.bus->delay_ms(s_imu.bus->ctx, 50);   /* arranque del giro, antes de vaciar la FIFO */
    if (err == SENSOR_OK) err = sensor_bus_write_u8(&s_bus, s_imu.addr, BMI_CMD, BMI_CMD_FIFO_FLUSH);
    return err;
}

static void imu_atender(void) {
    uint8_t l[2];
    if (s_bus.read(s_bus.ctx, s_imu.addr, BMI_FIFO_LENGTH_0, l, 2) != SENSOR_OK) { s_i2c_err++; return; }
    uint32_t len = (uint32_t)l[0] | (uint32_t)(l[1] & 0x3F) << 8;
    if (len > s_fifo_max) s_fifo_max = len;
    /* Si la FIFO llega a llenarse se pisan las muestras más viejas: se cuenta y se informa. */
    if (len + BMI_FRAME > BMI_FIFO_BYTES) s_fifo_desbordes++;
    uint32_t n = len / BMI_FRAME;
    if (n == 0) return;
    int64_t t_lectura = ahora_us();
    const int64_t periodo = 1000000 / cfg.imu.odr;
    static uint8_t buf[21 * BMI_FRAME];
    uint32_t hechos = 0;
    while (hechos < n) {
        uint32_t k = n - hechos;
        if (k > 21) k = 21;
        if (s_bus.read(s_bus.ctx, s_imu.addr, BMI_FIFO_DATA, buf, k * BMI_FRAME) != SENSOR_OK) { s_i2c_err++; return; }
        for (uint32_t i = 0; i < k; i++) {
            const uint8_t *f = buf + i * BMI_FRAME;
            int16_t v[6];
            for (int j = 0; j < 6; j++) v[j] = (int16_t)((uint16_t)f[2 * j + 1] << 8 | f[2 * j]);
            /* Orden de la trama sin encabezado: giro (x, y, z) y después acelerómetro (x, y, z). */
            int64_t t = t_lectura - (int64_t)(n - 1 - (hechos + i)) * periodo;
            printf("I,%lu,%lld,%d,%d,%d,%d,%d,%d\n", (unsigned long)s_seq_imu++, t,
                   v[3], v[4], v[5], v[0], v[1], v[2]);
        }
        hechos += k;
    }
}

/* ---------- BMM350 ---------- */

static int mag_iniciar(void) {
    int err = bmm350_init(&s_mag, &s_bus, BMM350_ADDR_LOW, cfg.mag.odr_mhz, cfg.mag.avg);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bmm350_init(&s_mag, &s_bus, BMM350_ADDR_HIGH, cfg.mag.odr_mhz, cfg.mag.avg);
    return err;
}

static void mag_atender(int64_t t) {
    /* Se pregunta solo cuando ya pasó el 75 % del período: evita leer dos veces la misma muestra. */
    int64_t periodo = 1000000000LL / cfg.mag.odr_mhz;
    if (t - s_ult_mag < periodo * 3 / 4) return;
    bmm350_raw_t r;
    int err = bmm350_read_raw(&s_mag, &r);
    if (err == SENSOR_ERR_NOT_READY) return;
    if (err != SENSOR_OK) { s_i2c_err++; return; }
    s_ult_mag = t;
    bmm350_reading_t c;
    bmm350_compensate(&s_mag, &r, &c);
    printf("M,%lu,%lld,%ld,%ld,%ld,%ld,%.4f,%.4f,%.4f,%.4f\n", (unsigned long)s_seq_mag++, t,
           (long)r.raw[0], (long)r.raw[1], (long)r.raw[2], (long)r.raw[3],
           c.mag_ut[0], c.mag_ut[1], c.mag_ut[2], c.temperature_c);
}

/* ---------- BME688 en modo forzado, sin bloquear ---------- */

static uint8_t os_code(uint8_t n) {   /* igual que el bloque: 1→1, 2→2, 4→3, 8→4, 16→5 */
    uint8_t c = 1;
    while (n > 1 && c < 5) { n >>= 1; c++; }
    return c;
}

static int amb_iniciar(void) {
    bme688_settings_t st = { .os_temp = cfg.amb.os_t, .os_press = cfg.amb.os_p, .os_hum = cfg.amb.os_h,
                             .heater_temp_c = cfg.amb.calor_c, .heater_ms = cfg.amb.calor_ms };
    int err = bme688_init(&s_amb, &s_bus, BME688_ADDR_LOW, &st);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bme688_init(&s_amb, &s_bus, BME688_ADDR_HIGH, &st);
    return err;
}

static void amb_atender(int64_t t) {
    if (!s_amb_midiendo) {
        if (s_seq_amb > 0 && t - s_ult_amb < (int64_t)cfg.amb.periodo_ms * 1000) return;
        uint8_t meas = (uint8_t)(os_code(cfg.amb.os_t) << 5 | os_code(cfg.amb.os_p) << 2 | 0x01);
        if (sensor_bus_write_u8(&s_bus, s_amb.addr, AMB_CTRL_MEAS, meas) != SENSOR_OK) { s_i2c_err++; return; }
        s_amb_midiendo = true;
        s_amb_disparo = t;
        s_ult_amb = t;
        return;
    }
    if (t - s_amb_disparo < 5000) return;
    uint8_t st = 0;
    if (sensor_bus_read_u8(&s_bus, s_amb.addr, AMB_MEAS_STATUS_0, &st) != SENSOR_OK) { s_i2c_err++; return; }
    if (!(st & 0x80)) {
        if (t - s_amb_disparo > 1000000) { s_amb_midiendo = false; printf("# bme688 sin_dato_en_1s\n"); }
        return;
    }
    uint8_t d[15];
    if (s_bus.read(s_bus.ctx, s_amb.addr, AMB_PRESS_MSB, d, sizeof d) != SENSOR_OK) { s_i2c_err++; return; }
    s_amb_midiendo = false;
    /* Mismo desarmado que bme688_read del bloque (registros 0x1F..0x2D). */
    uint32_t p_adc = (uint32_t)d[0] << 12 | (uint32_t)d[1] << 4 | (uint32_t)(d[2] >> 4);
    uint32_t t_adc = (uint32_t)d[3] << 12 | (uint32_t)d[4] << 4 | (uint32_t)(d[5] >> 4);
    uint16_t h_adc = (uint16_t)((uint16_t)d[6] << 8 | d[7]);
    uint16_t g_adc = (uint16_t)((uint16_t)d[13] << 2 | (d[14] >> 6));
    uint8_t g_rango = d[14] & 0x0F;
    uint8_t g_valido = (d[14] >> 5) & 1, estable = (d[14] >> 4) & 1;
    int16_t t_cc = bme688_compensate_temperature(&s_amb, t_adc);   /* deja t_fine para P y H */
    uint32_t p_pa = bme688_compensate_pressure(&s_amb, p_adc);
    uint32_t h_mpct = bme688_compensate_humidity(&s_amb, h_adc);
    uint32_t g_ohm = (g_valido && estable) ? bme688_gas_resistance(g_adc, g_rango) : 0;
    printf("E,%lu,%lld,%lu,%lu,%u,%u,%u,%u,%u,%d,%lu,%lu,%lu\n", (unsigned long)s_seq_amb++, s_amb_disparo,
           (unsigned long)t_adc, (unsigned long)p_adc, h_adc, g_adc, g_rango, g_valido, estable,
           t_cc, (unsigned long)p_pa, (unsigned long)h_mpct, (unsigned long)g_ohm);
}

/* ---------- Calibraciones (B.4) ---------- */

static void cal_bme688(void) {
    int err = amb_iniciar();
    if (err != SENSOR_OK) { printf("ERR CAL bme688 init=%d\n", err); return; }
    uint8_t c1[23], c2[14], h[3];
    s_bus.read(s_bus.ctx, s_amb.addr, 0x8A, c1, sizeof c1);
    s_bus.read(s_bus.ctx, s_amb.addr, 0xE1, c2, sizeof c2);
    s_bus.read(s_bus.ctx, s_amb.addr, 0x00, h, sizeof h);
    printf("# cal bme688 direccion=0x%02X\n# cal bme688 r8A_A0=", s_amb.addr);
    for (int i = 0; i < 23; i++) printf("%02X", c1[i]);
    printf("\n# cal bme688 rE1_EE=");
    for (int i = 0; i < 14; i++) printf("%02X", c2[i]);
    printf("\n# cal bme688 r00_02=%02X%02X%02X\n", h[0], h[1], h[2]);
    const bme688_calib_t *k = &s_amb.cal;
    printf("# cal bme688 t1=%u t2=%d t3=%d p1=%u p2=%d p3=%d p4=%d p5=%d p6=%d p7=%d p8=%d p9=%d p10=%u "
           "h1=%u h2=%u h3=%d h4=%d h5=%d h6=%u h7=%d g1=%d g2=%d g3=%d res_heat_range=%u res_heat_val=%d\n",
           k->par_t1, k->par_t2, k->par_t3, k->par_p1, k->par_p2, k->par_p3, k->par_p4, k->par_p5,
           k->par_p6, k->par_p7, k->par_p8, k->par_p9, k->par_p10, k->par_h1, k->par_h2, k->par_h3,
           k->par_h4, k->par_h5, k->par_h6, k->par_h7, k->par_g1, k->par_g2, k->par_g3,
           k->res_heat_range, k->res_heat_val);
    printf("OK CAL bme688\n");
}

static void cal_bmm350(void) {
    int err = mag_iniciar();
    if (err != SENSOR_OK) { printf("ERR CAL bmm350 init=%d\n", err); return; }
    printf("# cal bmm350 direccion=0x%02X\n# cal bmm350 otp=", s_mag.addr);
    for (int i = 0; i < 32; i++) printf("%s%04X", i ? "," : "", s_mag.otp[i]);
    printf("\n# cal bmm350 offset=%.6f,%.6f,%.6f,%.6f sens=%.8f,%.8f,%.8f,%.8f tco=%.6f,%.6f,%.6f "
           "tcs=%.8f,%.8f,%.8f dut_t0=%.6f cross=%.8f,%.8f,%.8f,%.8f\n",
           s_mag.offset[0], s_mag.offset[1], s_mag.offset[2], s_mag.offset[3],
           s_mag.sens[0], s_mag.sens[1], s_mag.sens[2], s_mag.sens[3],
           s_mag.tco[0], s_mag.tco[1], s_mag.tco[2], s_mag.tcs[0], s_mag.tcs[1], s_mag.tcs[2],
           s_mag.dut_t0, s_mag.cross[0], s_mag.cross[1], s_mag.cross[2], s_mag.cross[3]);
    printf("OK CAL bmm350\n");
}

/* ---------- Comandos ---------- */

static long param(const char *linea, const char *clave, long actual) {
    char patron[24];
    snprintf(patron, sizeof patron, " %s=", clave);
    const char *p = strstr(linea, patron);
    return p ? strtol(p + strlen(patron), NULL, 0) : actual;
}

static void info(void) {
    printf("# info version=%s placa=%s corriendo=%d i2c_hz=%lu\n", VERSION, PLACA_ID, s_corriendo, (unsigned long)cfg.i2c_hz);
    printf("# info bmi270 on=%d odr=%u acc=%u gyr=%u\n", cfg.imu.on, cfg.imu.odr, cfg.imu.acc, cfg.imu.gyr);
    printf("# info bmm350 on=%d odr_mhz=%lu avg=%u\n", cfg.mag.on, (unsigned long)cfg.mag.odr_mhz, cfg.mag.avg);
    printf("# info bme688 on=%d periodo_ms=%lu calor_c=%u calor_ms=%u os_t=%u os_p=%u os_h=%u\n", cfg.amb.on,
           (unsigned long)cfg.amb.periodo_ms, cfg.amb.calor_c, cfg.amb.calor_ms, cfg.amb.os_t, cfg.amb.os_p, cfg.amb.os_h);
}

static void start(void) {
    s_imu_ok = s_mag_ok = s_amb_ok = false;
    int e1 = cfg.imu.on ? imu_iniciar() : 1;
    int e2 = cfg.mag.on ? mag_iniciar() : 1;
    int e3 = cfg.amb.on ? amb_iniciar() : 1;
    s_imu_ok = e1 == SENSOR_OK;
    s_mag_ok = e2 == SENSOR_OK;
    s_amb_ok = e3 == SENSOR_OK;
    if ((cfg.imu.on && !s_imu_ok) || (cfg.mag.on && !s_mag_ok) || (cfg.amb.on && !s_amb_ok)) {
        printf("ERR START bmi270=%d bmm350=%d bme688=%d\n", e1, e2, e3);
        return;
    }
    s_seq_imu = s_seq_mag = s_seq_amb = 0;
    s_fifo_max = s_fifo_desbordes = s_i2c_err = 0;
    s_amb_midiendo = false;
    s_t0 = esp_timer_get_time();
    s_ult_mag = -1000000; s_ult_amb = 0; s_ult_estado = 0;
    if (s_imu_ok) sensor_bus_write_u8(&s_bus, s_imu.addr, BMI_CMD, BMI_CMD_FIFO_FLUSH);
    s_corriendo = true;
    printf("OK START\n");
}

static void comando(char *linea) {
    linea[strcspn(linea, "\r\n")] = 0;
    if (strncmp(linea, "START", 5) == 0) { start(); return; }
    if (strncmp(linea, "STOP", 4) == 0) {
        s_corriendo = false;
        printf("S,%lld,%lu,%lu,%lu\nOK STOP muestras bmi270=%lu bmm350=%lu bme688=%lu\n", ahora_us(),
               (unsigned long)s_fifo_max, (unsigned long)s_fifo_desbordes, (unsigned long)s_i2c_err,
               (unsigned long)s_seq_imu, (unsigned long)s_seq_mag, (unsigned long)s_seq_amb);
        return;
    }
    if (s_corriendo) { printf("ERR ocupado: primero STOP\n"); return; }
    if (strncmp(linea, "INFO", 4) == 0) { info(); printf("OK INFO\n"); return; }
    if (strcmp(linea, "CAL bme688") == 0) { cal_bme688(); return; }
    if (strcmp(linea, "CAL bmm350") == 0) { cal_bmm350(); return; }
    if (strncmp(linea, "CFG bmi270", 10) == 0) {
        cfg.imu.on = (int)param(linea, "on", cfg.imu.on);
        cfg.imu.odr = (uint16_t)param(linea, "odr", cfg.imu.odr);
        cfg.imu.acc = (uint8_t)param(linea, "acc", cfg.imu.acc);
        cfg.imu.gyr = (uint16_t)param(linea, "gyr", cfg.imu.gyr);
    } else if (strncmp(linea, "CFG bmm350", 10) == 0) {
        cfg.mag.on = (int)param(linea, "on", cfg.mag.on);
        cfg.mag.odr_mhz = (uint32_t)param(linea, "odr_mhz", cfg.mag.odr_mhz);
        cfg.mag.avg = (uint8_t)param(linea, "avg", cfg.mag.avg);
    } else if (strncmp(linea, "CFG bme688", 10) == 0) {
        cfg.amb.on = (int)param(linea, "on", cfg.amb.on);
        cfg.amb.periodo_ms = (uint32_t)param(linea, "periodo_ms", cfg.amb.periodo_ms);
        cfg.amb.calor_c = (uint16_t)param(linea, "calor_c", cfg.amb.calor_c);
        cfg.amb.calor_ms = (uint16_t)param(linea, "calor_ms", cfg.amb.calor_ms);
        cfg.amb.os_t = (uint8_t)param(linea, "os_t", cfg.amb.os_t);
        cfg.amb.os_p = (uint8_t)param(linea, "os_p", cfg.amb.os_p);
        cfg.amb.os_h = (uint8_t)param(linea, "os_h", cfg.amb.os_h);
    } else if (strncmp(linea, "CFG i2c", 7) == 0) {
        cfg.i2c_hz = (uint32_t)param(linea, "hz", cfg.i2c_hz);
        bus_abrir();
    } else {
        printf("ERR comando desconocido\n");
        return;
    }
    info();
    printf("OK CFG\n");
}

/* Lee la consola sin bloquear y arma líneas. */
static void consola(void) {
    static char linea[128];
    static size_t n;
    uint8_t c;
    while (consola_leer(&c)) {
        if (c == '\n' || c == '\r') {
            if (n) { linea[n] = 0; comando(linea); n = 0; }
        } else if (n < sizeof linea - 1) {
            linea[n++] = (char)c;
        }
    }
}

void app_main(void) {
    consola_iniciar(16384, 1024);
    static char salida[8192];
    setvbuf(stdout, salida, _IOFBF, sizeof salida);   /* se baja a la consola una vez por vuelta */

    bus_abrir();
    printf("# %s listo\n", VERSION);
    info();
    fflush(stdout);

    for (;;) {
        consola();
        if (s_corriendo) {
            int64_t t = ahora_us();
            if (s_imu_ok) imu_atender();
            if (s_mag_ok) mag_atender(t);
            if (s_amb_ok) amb_atender(t);
            if (t - s_ult_estado >= 1000000) {
                s_ult_estado = t;
                printf("S,%lld,%lu,%lu,%lu\n", t, (unsigned long)s_fifo_max,
                       (unsigned long)s_fifo_desbordes, (unsigned long)s_i2c_err);
            }
        }
        fflush(stdout);
        vTaskDelay(1);
    }
}
