/*
 * Firmware de diagnóstico del banco FirmLab (Parte B.2), para cualquier placa con perfil en placas/.
 *
 * Se compila para una placa con herramientas/compilar.py --firmware diagnostico --placa <id>: los
 * pines y los extras salen de su perfil (placa_gen.h). Al arrancar corre las pruebas que no
 * necesitan al dueño (chip, PSRAM, I²C, IDs de los sensores, el expansor si lo hay, una lectura de
 * cada sensor) y después espera comandos de una línea por la consola:
 *
 *   diag                 repite el diagnóstico
 *   blink <gpio> <n>     hace parpadear un GPIO n veces (500 ms), para ubicar un LED
 *   fijo <gpio> <0|1> <s> deja un GPIO en un nivel s segundos
 *   watch <gpio> <s>     muestra los cambios de un GPIO de entrada durante s segundos (botones)
 *   crudo                registros crudos de los tres sensores (varias muestras)
 *   bmipasos             el arranque del BMI270 paso a paso
 *   rd <dir> <reg> <n>   lee n bytes de un registro I²C (solo lectura; acepta 0x..)
 *   tiempos              cuánto tarda cada paso de los tres sensores (tiempos.c), 10 veces
 * y, si el perfil declara lo que necesitan:
 *   fxl                  lee las 8 entradas del expansor FXL6408
 *   sd                   monta la microSD, escribe y lee /sdcard/banco.txt (solo con permiso)
 *   lora                 lee RegVersion y RegOpMode del SX1276 (solo lectura, nunca TX)
 *   termo                tres lecturas de 16 bits del MAX6675
 *   miso                 nivel de MISO con cada CS del SPI seleccionado (solo entrada)
 *
 * Los GPIO del perfil marcados como reservados (flash, PSRAM, USB, arranque) y los de los buses
 * nunca se mueven.
 *
 * Toda línea de resultado empieza con "DIAG " y sigue con clave=valor, para que
 * herramientas/diagnostico.py la lea. No imprime la MAC ni ningún identificador único.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "banco_placa.h"
#include "bme688.h"
#include "bmi270.h"
#include "bmm350.h"
#include "driver/gpio.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_chip_info.h"
#include "esp_flash.h"
#include "sdkconfig.h"
#if CONFIG_SPIRAM
#include "esp_psram.h"
#define PSRAM_BYTES() ((unsigned)esp_psram_get_size())
#else
#define PSRAM_BYTES() 0u   /* la placa no declara PSRAM en su perfil */
#endif
#include "esp_timer.h"
#include "firmlab_i2c.h"
#include "firmlab_sdcard.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "fxl6408.h"
#include "tiempos.h"

static firmlab_i2c_t s_i2c;
static sensor_bus_t s_bus;
#ifdef PLACA_EXP_FXL6408
static fxl6408_t s_fxl;
static bool s_fxl_ok;
#endif

/* ---------- Chip y memoria ---------- */

static void diag_chip(void) {
    esp_chip_info_t info;
    esp_chip_info(&info);
    uint32_t flash = 0;
    esp_flash_get_size(NULL, &flash);
    printf("DIAG chip modelo=%d revision=v%d.%d nucleos=%d flash_bytes=%lu psram_bytes=%u\n",
           info.model, info.revision / 100, info.revision % 100, info.cores,
           (unsigned long)flash, PSRAM_BYTES());
}

/* ---------- I²C ---------- */

static void diag_i2c(void) {
    uint8_t found[32];
    int n = firmlab_i2c_scan(&s_i2c, found, 32);
    printf("DIAG i2c_scan n=%d direcciones=", n);
    for (int i = 0; i < n; i++) printf("%s0x%02X", i ? "," : "", found[i]);
    printf("\n");

    /* Registro de identificación crudo de cada sensor, en sus dos direcciones posibles. */
    static const struct { const char *nombre; uint8_t addr[2]; uint8_t reg; uint8_t dummy; } ids[] = {
        { "bme688", { 0x76, 0x77 }, 0xD0, 0 },
        { "bmi270", { 0x68, 0x69 }, 0x00, 0 },
        /* El BMM350 entrega 2 bytes de relleno antes del dato en cada lectura I²C. */
        { "bmm350", { 0x14, 0x15 }, 0x00, 2 },
        /* El BMA530 (0x18) no va en esta lista: en la IM-V2, leerlo durante el arranque dejó al
         * FXL6408 (0x44) sin responder lecturas hasta reiniciar (entregas/hardware/hallazgos-2026-12.md). El
         * escaneo lo muestra y «rd 0x18 0x00 1» lo identifica (0xC2). */
    };
    for (size_t k = 0; k < sizeof ids / sizeof ids[0]; k++) {
        for (int j = 0; j < 2; j++) {
            uint8_t buf[3] = { 0 };
            int err = s_bus.read(s_bus.ctx, ids[k].addr[j], ids[k].reg, buf, 1 + ids[k].dummy);
            if (err == SENSOR_OK)
                printf("DIAG id sensor=%s direccion=0x%02X registro=0x%02X valor=0x%02X\n",
                       ids[k].nombre, ids[k].addr[j], ids[k].reg, buf[ids[k].dummy]);
        }
    }
}

/* ---------- Expansor FXL6408 (si el perfil lo declara) ---------- */

#ifdef PLACA_EXP_FXL6408
static void diag_fxl(void) {
    int err = fxl6408_init(&s_fxl, &s_bus, PLACA_EXP_FXL6408);
    s_fxl_ok = (err == SENSOR_OK);
    printf("DIAG fxl6408 direccion=0x%02X init=%d\n", PLACA_EXP_FXL6408, err);
    if (!s_fxl_ok) return;
    /* Las salidas que el perfil pide en alto (por ejemplo, los CS del SPI: nadie seleccionado). */
    static const int altas[] = PLACA_EXP_SALIDAS_ALTAS;
    err = 0;
    for (size_t i = 0; i < sizeof altas / sizeof altas[0]; i++)
        if (altas[i] >= 0) err |= fxl6408_output(&s_fxl, (uint8_t)altas[i], 1);
    /* Leer el registro de estado de salida de vuelta comprueba que el chip guardó el cambio. */
    uint8_t out = 0;
    int rerr = sensor_bus_read_u8(&s_bus, PLACA_EXP_FXL6408, 0x05, &out);
    printf("DIAG fxl6408 salidas_err=%d reg_salida=0x%02X lectura=%d\n", err, out, rerr);
}

static void cmd_fxl(void) {
    if (!s_fxl_ok) { printf("DIAG fxl_in error=sin_fxl\n"); return; }
    uint8_t in = 0;
    int err = sensor_bus_read_u8(&s_bus, PLACA_EXP_FXL6408, 0x0F, &in);
    printf("DIAG fxl_in err=%d estado=0x%02X\n", err, in);
}
/* El cuelgue del FXL6408 de 2026-12-14: el diagnóstico v2 leía, justo después de abrir el bus, el ID
 * de cada sensor en sus dos direcciones, también el BMA530 (0x18/0x19) y el FXL6408 (0x43/0x44), y
 * después el FXL6408 dejaba de responder lecturas. Esto rehace esa secuencia (con el bus recién
 * abierto, como al arrancar) con o sin el BMA530, y lee el FXL6408 después. Solo lecturas. */
/* mascara: 1 bme688, 2 bmi270, 4 bmm350, 8 bma530, 16 ids del fxl6408, 32 reabrir el bus. */
static void cmd_bma_mascara(int m);
static void cmd_bma_repro(int con_bma) { cmd_bma_mascara(con_bma ? 63 : 55); }

static void cmd_bma_mascara(int m) {
    int con_bma = (m & 8) != 0;
    firmlab_i2c_config_t icfg = { .port = 0, .scl_io = PLACA_I2C_SCL, .sda_io = PLACA_I2C_SDA,
                                  .freq_hz = 100000, .internal_pullups = PLACA_I2C_PULLUPS_INTERNOS };
    esp_err_t e = ESP_OK;
    if (m & 32) {
        firmlab_i2c_deinit(&s_i2c);
        e = firmlab_i2c_init(&s_i2c, &icfg);
        firmlab_i2c_sensor_bus(&s_i2c, &s_bus);
    }
    printf("DIAG bmarepro mascara=%d con_bma=%d i2c_init=%s\n", m, con_bma, esp_err_to_name(e));
    static const struct { const char *n; uint8_t addr[2]; uint8_t reg; uint8_t dummy; } ids[] = {
        { "bme688", { 0x76, 0x77 }, 0xD0, 0 }, { "bmi270", { 0x68, 0x69 }, 0x00, 0 },
        { "bmm350", { 0x14, 0x15 }, 0x00, 2 }, { "bma530", { 0x18, 0x19 }, 0x00, 0 },
        { "fxl6408", { 0x43, 0x44 }, 0x01, 0 },
    };
    for (size_t k = 0; k < sizeof ids / sizeof ids[0]; k++) {
        if (!(m & (1 << k))) continue;
        for (int j = 0; j < 2; j++) {
            uint8_t buf[3] = { 0 };
            int err = s_bus.read(s_bus.ctx, ids[k].addr[j], ids[k].reg, buf, 1 + ids[k].dummy);
            printf("DIAG bmarepro id=%s direccion=0x%02X err=%d valor=0x%02X\n", ids[k].n, ids[k].addr[j], err, buf[ids[k].dummy]);
        }
    }
    int err = fxl6408_init(&s_fxl, &s_bus, PLACA_EXP_FXL6408);
    s_fxl_ok = (err == SENSOR_OK);
    uint8_t v = 0;
    int rerr = sensor_bus_read_u8(&s_bus, PLACA_EXP_FXL6408, 0x01, &v);
    printf("DIAG bmarepro fxl_init=%d fxl_id_err=%d fxl_id=0x%02X\n", err, rerr, v);
    static const int altas[] = PLACA_EXP_SALIDAS_ALTAS;
    for (size_t i = 0; s_fxl_ok && i < sizeof altas / sizeof altas[0]; i++)
        if (altas[i] >= 0) fxl6408_output(&s_fxl, (uint8_t)altas[i], 1);
}

/* Todos los registros del FXL6408 (hoja de datos, tabla 6), solo lectura. */
static void cmd_fxlregs(void) {
    static const uint8_t regs[] = {0x01, 0x03, 0x05, 0x07, 0x09, 0x0B, 0x0D, 0x0F, 0x11, 0x13};
    for (size_t i = 0; i < sizeof regs; i++) {
        uint8_t v = 0;
        int err = sensor_bus_read_u8(&s_bus, PLACA_EXP_FXL6408, regs[i], &v);
        printf("DIAG fxlreg reg=0x%02X valor=0x%02X err=%d\n", regs[i], v, err);
    }
}

/* Una salida del expansor que el perfil nombra (expansor.salidas), en un nivel durante s segundos;
 * después vuelve al nivel que tenía. Solo las nombradas: ningún otro pin del expansor. */
static void cmd_exp(const char *nombre, int nivel, int s) {
    static const char *nombres[] = PLACA_EXP_NOMBRES;
    static const int pines[] = PLACA_EXP_PINES;
    if (!s_fxl_ok) { printf("DIAG exp error=sin_fxl\n"); return; }
    for (int i = 0; i < PLACA_EXP_N_NOMBRADAS; i++) {
        if (strcmp(nombres[i], nombre) != 0) continue;
        uint8_t antes = 0;
        sensor_bus_read_u8(&s_bus, PLACA_EXP_FXL6408, 0x05, &antes);
        int previo = (antes >> pines[i]) & 1;
        int err = fxl6408_output(&s_fxl, (uint8_t)pines[i], nivel ? 1 : 0);
        printf("DIAG exp nombre=%s pin=%d nivel=%d err=%d\n", nombre, pines[i], nivel ? 1 : 0, err);
        fflush(stdout);
        vTaskDelay(pdMS_TO_TICKS(s * 1000));
        err = fxl6408_output(&s_fxl, (uint8_t)pines[i], (uint8_t)previo);
        printf("DIAG exp nombre=%s pin=%d vuelve=%d err=%d fin=ok\n", nombre, pines[i], previo, err);
        return;
    }
    printf("DIAG exp nombre=%s error=no_esta_en_el_perfil\n", nombre);
}
#else
static void diag_fxl(void) { printf("DIAG expansor ninguno\n"); }
static void cmd_fxl(void) { printf("DIAG fxl_in error=la_placa_no_tiene\n"); }
static void cmd_fxlregs(void) { printf("DIAG fxlreg error=la_placa_no_tiene\n"); }
static void cmd_bma_repro(int con_bma) { (void)con_bma; printf("DIAG bmarepro error=la_placa_no_tiene\n"); }
static void cmd_bma_mascara(int m) { (void)m; printf("DIAG bmarepro error=la_placa_no_tiene\n"); }
static void cmd_exp(const char *nombre, int nivel, int s) { (void)nombre; (void)nivel; (void)s; printf("DIAG exp error=la_placa_no_tiene\n"); }
#endif

/* ---------- Chip selects del SPI: un GPIO, o una salida del expansor (>= PLACA_EXP_BASE) ---------- */

#ifdef PLACA_SPI_HOST
static bool cs_listo(int cs) {
#ifdef PLACA_EXP_FXL6408
    if (cs >= PLACA_EXP_BASE) return s_fxl_ok;
#endif
    return cs < PLACA_EXP_BASE;
}

static void cs_poner(int cs, int nivel) {
#ifdef PLACA_EXP_FXL6408
    if (cs >= PLACA_EXP_BASE) { fxl6408_set(&s_fxl, (uint8_t)(cs - PLACA_EXP_BASE), nivel ? 1 : 0); return; }
#endif
    gpio_set_level(cs, nivel);
}

/* Todos los CS en alto: nadie seleccionado. */
static void cs_todos_altos(void) {
#ifdef PLACA_SPI_CS_TODOS
    static const int cs[] = PLACA_SPI_CS_TODOS;
    for (size_t i = 0; i < sizeof cs / sizeof cs[0]; i++) {
        if (!cs_listo(cs[i])) continue;
#ifdef PLACA_EXP_FXL6408
        if (cs[i] >= PLACA_EXP_BASE) { fxl6408_output(&s_fxl, (uint8_t)(cs[i] - PLACA_EXP_BASE), 1); continue; }
#endif
        gpio_reset_pin(cs[i]);
        gpio_set_direction(cs[i], GPIO_MODE_OUTPUT);
        gpio_set_level(cs[i], 1);
    }
#endif
}
#endif

/* ---------- Sensores con los bloques de FirmLab ---------- */

static void diag_sensores(void) {
    bme688_t bme;
    bme688_settings_t bs = { .os_temp = 2, .os_press = 4, .os_hum = 1, .heater_temp_c = 300, .heater_ms = 100 };
    int err = bme688_init(&bme, &s_bus, BME688_ADDR_HIGH, &bs);
    if (err != SENSOR_OK) err = bme688_init(&bme, &s_bus, BME688_ADDR_LOW, &bs);
    printf("DIAG bme688 init=%d direccion=0x%02X\n", err, bme.addr);
    if (err == SENSOR_OK) {
        bme688_reading_t r;
        err = bme688_read(&bme, &r);
        printf("DIAG bme688 lectura=%d temp_cc=%d presion_pa=%lu hum_mpct=%lu gas_ohm=%lu gas_valido=%u\n",
               err, r.temperature_cc, (unsigned long)r.pressure_pa, (unsigned long)r.humidity_mpct,
               (unsigned long)r.gas_ohm, r.gas_valid);
    }

    bmi270_t imu;
    bmi270_settings_t is = { .odr_hz = 100, .acc_range_g = 8, .gyr_range_dps = 500 };
    err = bmi270_init(&imu, &s_bus, BMI270_ADDR_LOW, &is);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bmi270_init(&imu, &s_bus, BMI270_ADDR_HIGH, &is);
    uint8_t st = 0xFF;
    bmi270_internal_status(&imu, &st);
    printf("DIAG bmi270 init=%d direccion=0x%02X internal_status=0x%02X\n", err, imu.addr, st);
    if (err == SENSOR_OK) {
        bmi270_reading_t r;
        int64_t t0 = esp_timer_get_time();
        do { err = bmi270_read(&imu, &r); } while (err == SENSOR_ERR_NOT_READY && esp_timer_get_time() - t0 < 200000);
        printf("DIAG bmi270 lectura=%d acc_mg=%ld,%ld,%ld gyr_mdps=%ld,%ld,%ld\n", err,
               (long)r.acc_mg[0], (long)r.acc_mg[1], (long)r.acc_mg[2],
               (long)r.gyr_mdps[0], (long)r.gyr_mdps[1], (long)r.gyr_mdps[2]);
    }

    bmm350_t mag;
    err = bmm350_init(&mag, &s_bus, BMM350_ADDR_LOW, 25000, 2);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bmm350_init(&mag, &s_bus, BMM350_ADDR_HIGH, 25000, 2);
    printf("DIAG bmm350 init=%d direccion=0x%02X\n", err, mag.addr);
    if (err == SENSOR_OK) {
        bmm350_reading_t r;
        int64_t t0 = esp_timer_get_time();
        do { err = bmm350_read(&mag, &r); vTaskDelay(pdMS_TO_TICKS(5)); }
        while (err == SENSOR_ERR_NOT_READY && esp_timer_get_time() - t0 < 500000);
        printf("DIAG bmm350 lectura=%d mag_ut=%.2f,%.2f,%.2f temp_c=%.2f\n", err,
               r.mag_ut[0], r.mag_ut[1], r.mag_ut[2], r.temperature_c);
    }
}

/* ---------- microSD (solo por comando, si el perfil la declara) ---------- */

#ifdef PLACA_SD_CS
static void sd_set_cs(void *ctx, bool level) {
    (void)ctx;
    cs_poner(PLACA_SD_CS, level ? 1 : 0);
}

static void cmd_sd(void) {
    if (!cs_listo(PLACA_SD_CS)) { printf("DIAG sd error=sin_expansor\n"); return; }
    cs_todos_altos();
    firmlab_sdcard_config_t cfg = {
        .host = PLACA_SPI_HOST, .mosi_io = PLACA_SPI_MOSI, .miso_io = PLACA_SPI_MISO, .sclk_io = PLACA_SPI_SCLK,
        .max_freq_khz = PLACA_SD_KHZ, .mount_point = "/sdcard",
    };
    if (PLACA_SD_CS < PLACA_EXP_BASE) cfg.cs_io = PLACA_SD_CS;
    else { cfg.cs_io = -1; cfg.set_cs = sd_set_cs; cfg.cs_ctx = NULL; }
    esp_err_t err = firmlab_sdcard_mount(&cfg);   /* el bloque monta sin formatear nunca */
    printf("DIAG sd montaje=%s\n", esp_err_to_name(err));
    if (err != ESP_OK) return;
    const char *texto = "banco firmlab: prueba de escritura y lectura\n";
    FILE *f = fopen("/sdcard/banco.txt", "w");
    int escritos = f ? fputs(texto, f) : -1;
    if (f) fclose(f);
    char leido[96] = { 0 };
    f = fopen("/sdcard/banco.txt", "r");
    if (f) { fgets(leido, sizeof leido, f); fclose(f); }
    printf("DIAG sd escritura=%s lectura=%s\n", escritos >= 0 ? "ok" : "error",
           strcmp(leido, texto) == 0 ? "ok" : "distinta");
    firmlab_sdcard_unmount();
    printf("DIAG sd desmontada=ok\n");
}
#else
static void cmd_sd(void) { printf("DIAG sd error=la_placa_no_tiene\n"); }
#endif

/* ---------- LED y botones ---------- */

/* GPIO que este firmware nunca toca: los reservados del perfil y los de los buses. */
static bool gpio_reservado(int g) { return placa_gpio_reservado(g); }

static void cmd_blink(int g, int n) {
    if (gpio_reservado(g)) { printf("DIAG blink gpio=%d error=reservado\n", g); return; }
    gpio_reset_pin(g);
    gpio_set_direction(g, GPIO_MODE_OUTPUT);
    for (int i = 0; i < n; i++) {
        gpio_set_level(g, 1); vTaskDelay(pdMS_TO_TICKS(500));
        gpio_set_level(g, 0); vTaskDelay(pdMS_TO_TICKS(500));
    }
    gpio_reset_pin(g);   /* vuelve a entrada, como estaba */
    printf("DIAG blink gpio=%d veces=%d fin=ok\n", g, n);
}

static void cmd_watch(int g, int s) {
    if (gpio_reservado(g) && g != PLACA_GPIO_BOOT) { printf("DIAG watch gpio=%d error=reservado\n", g); return; }
    /* El pin de BOOT se puede leer como entrada sin riesgo. */
    gpio_reset_pin(g);
    gpio_set_direction(g, GPIO_MODE_INPUT);
    gpio_set_pull_mode(g, GPIO_PULLUP_ONLY);
    int prev = gpio_get_level(g);
    printf("DIAG watch gpio=%d inicio=%d\n", g, prev);
    int64_t fin = esp_timer_get_time() + (int64_t)s * 1000000;
    while (esp_timer_get_time() < fin) {
        int v = gpio_get_level(g);
        if (v != prev) {
            printf("DIAG watch gpio=%d t_ms=%lld nivel=%d\n", g, esp_timer_get_time() / 1000, v);
            prev = v;
        }
        vTaskDelay(pdMS_TO_TICKS(10));
    }
    gpio_reset_pin(g);
    printf("DIAG watch gpio=%d fin=ok\n", g);
}


/* ---------- Registros crudos (para separar fallas de driver y de hardware) ---------- */

static void imprimir_hex(const char *etq, const uint8_t *d, int n) {
    printf("%s=", etq);
    for (int i = 0; i < n; i++) printf("%02X", d[i]);
    printf("\n");
}

static void cmd_rd(int addr, int reg, int n) {
    uint8_t d[32] = { 0 };
    if (n < 1 || n > 32) n = 1;
    int err = s_bus.read(s_bus.ctx, (uint8_t)addr, (uint8_t)reg, d, (size_t)n);
    printf("DIAG rd direccion=0x%02X registro=0x%02X n=%d err=%d ", addr, reg, n, err);
    imprimir_hex("datos", d, n);
}

/* El BMI270 paso a paso: id, reinicio, id otra vez, con el error de cada transacción. */
static void cmd_bmi_pasos(void) {
    uint8_t id = 0, st = 0, a = BMI270_ADDR_LOW;
    int e1 = sensor_bus_read_u8(&s_bus, a, 0x00, &id);
    if (e1 != SENSOR_OK || id != 0x24) { a = BMI270_ADDR_HIGH; e1 = sensor_bus_read_u8(&s_bus, a, 0x00, &id); }
    printf("DIAG bmi_pasos direccion=0x%02X id_antes err=%d id=0x%02X\n", a, e1, id);
    int e2 = sensor_bus_write_u8(&s_bus, a, 0x7E, 0xB6);
    printf("DIAG bmi_pasos soft_reset err=%d\n", e2);
    for (int ms = 1; ms <= 64; ms *= 2) {
        vTaskDelay(pdMS_TO_TICKS(ms));
        id = 0;
        int e = sensor_bus_read_u8(&s_bus, a, 0x00, &id);
        printf("DIAG bmi_pasos tras_ms=%d err=%d id=0x%02X\n", ms, e, id);
    }
    int e3 = sensor_bus_read_u8(&s_bus, a, 0x21, &st);
    printf("DIAG bmi_pasos internal_status err=%d valor=0x%02X\n", e3, st);
}

static void cmd_crudo(void) {
    /* BMI270: init del bloque y después 10 muestras en ~1 s con STATUS, PWR_CTRL y los 12 bytes. */
    bmi270_t imu;
    bmi270_settings_t is = { .odr_hz = 100, .acc_range_g = 8, .gyr_range_dps = 500 };
    int err = bmi270_init(&imu, &s_bus, BMI270_ADDR_LOW, &is);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bmi270_init(&imu, &s_bus, BMI270_ADDR_HIGH, &is);
    printf("DIAG crudo_bmi270 init=%d\n", err);
    for (int i = 0; i < 10 && err == SENSOR_OK; i++) {
        vTaskDelay(pdMS_TO_TICKS(100));
        uint8_t st = 0, pwr = 0, gconf[2] = { 0 }, d[12] = { 0 }, errreg = 0;
        sensor_bus_read_u8(&s_bus, imu.addr, 0x03, &st);
        sensor_bus_read_u8(&s_bus, imu.addr, 0x7D, &pwr);
        sensor_bus_read_u8(&s_bus, imu.addr, 0x02, &errreg);
        s_bus.read(s_bus.ctx, imu.addr, 0x42, gconf, 2);
        s_bus.read(s_bus.ctx, imu.addr, 0x0C, d, 12);
        printf("DIAG crudo_bmi270 i=%d t_ms=%lld status=0x%02X err_reg=0x%02X pwr_ctrl=0x%02X gyr_conf=0x%02X gyr_range=0x%02X ",
               i, esp_timer_get_time() / 1000, st, errreg, pwr, gconf[0], gconf[1]);
        imprimir_hex("datos", d, 12);
    }

    /* BME688: init del bloque y 3 mediciones forzadas; registros de configuración y 0x1D..0x2D. */
    bme688_t bme;
    bme688_settings_t bs = { .os_temp = 2, .os_press = 4, .os_hum = 1, .heater_temp_c = 300, .heater_ms = 100 };
    err = bme688_init(&bme, &s_bus, BME688_ADDR_LOW, &bs);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bme688_init(&bme, &s_bus, BME688_ADDR_HIGH, &bs);
    uint8_t cfg[3] = { 0 }, rh = 0, gw = 0, cg = 0, hum = 0, meas = 0;
    sensor_bus_read_u8(&s_bus, bme.addr, 0x5A, &rh);
    sensor_bus_read_u8(&s_bus, bme.addr, 0x64, &gw);
    sensor_bus_read_u8(&s_bus, bme.addr, 0x71, &cg);
    sensor_bus_read_u8(&s_bus, bme.addr, 0x72, &hum);
    sensor_bus_read_u8(&s_bus, bme.addr, 0x74, &meas);
    s_bus.read(s_bus.ctx, bme.addr, 0xF0, cfg, 1);
    printf("DIAG crudo_bme688 init=%d res_heat_0=0x%02X gas_wait_0=0x%02X ctrl_gas_1=0x%02X ctrl_hum=0x%02X ctrl_meas=0x%02X variant_id=0x%02X res_heat_val=%d res_heat_range=%u\n",
           err, rh, gw, cg, hum, meas, cfg[0], bme.cal.res_heat_val, bme.cal.res_heat_range);
    for (int i = 0; i < 3 && err == SENSOR_OK; i++) {
        bme688_reading_t r;
        int e = bme688_read(&bme, &r);
        uint8_t d[17] = { 0 };
        s_bus.read(s_bus.ctx, bme.addr, 0x1D, d, 17);
        printf("DIAG crudo_bme688 i=%d lectura=%d gas_ohm=%lu ", i, e, (unsigned long)r.gas_ohm);
        imprimir_hex("r1D_2D", d, 17);
    }

    /* BMM350: init del bloque y 10 lecturas crudas de 0x30..0x3C (con los 2 bytes de relleno). */
    bmm350_t mag;
    err = bmm350_init(&mag, &s_bus, BMM350_ADDR_LOW, 25000, 2);
    if (err == SENSOR_ERR_ID || err == SENSOR_ERR_BUS) err = bmm350_init(&mag, &s_bus, BMM350_ADDR_HIGH, 25000, 2);
    printf("DIAG crudo_bmm350 init=%d off=%.1f,%.1f,%.1f,%.2f sens=%.4f,%.4f,%.4f,%.4f tco=%.3f,%.3f,%.3f tcs=%.6f,%.6f,%.6f t0=%.2f cross=%.4f,%.4f,%.4f,%.4f\n",
           err, mag.offset[0], mag.offset[1], mag.offset[2], mag.offset[3],
           mag.sens[0], mag.sens[1], mag.sens[2], mag.sens[3], mag.tco[0], mag.tco[1], mag.tco[2],
           mag.tcs[0], mag.tcs[1], mag.tcs[2], mag.dut_t0, mag.cross[0], mag.cross[1], mag.cross[2], mag.cross[3]);
    for (int i = 0; i < 10 && err == SENSOR_OK; i++) {
        vTaskDelay(pdMS_TO_TICKS(100));
        uint8_t d[15] = { 0 };
        s_bus.read(s_bus.ctx, mag.addr, 0x30, d, 15);
        printf("DIAG crudo_bmm350 i=%d ", i);
        imprimir_hex("r30_3C", d + 2, 13);
    }
    printf("DIAG crudo fin\n");
}


/* ---------- SPI de solo lectura: LoRa (SX1276) y termocupla (MAX6675), si el perfil los declara ----------
 * Seguridad: al SX1276 solo se le LEEN registros (bit 7 de la dirección en 0 = lectura). Nunca se
 * escribe RegOpMode, así que el módulo no puede pasar a TX. Los CS vuelven a alto al terminar; el
 * bus se libera para que el comando sd lo pueda usar. */
#ifdef PLACA_SPI_HOST
#include "driver/spi_master.h"

__attribute__((unused)) static spi_device_handle_t spi_abrir(int modo, int hz) {
    spi_bus_config_t bus = { .mosi_io_num = PLACA_SPI_MOSI, .miso_io_num = PLACA_SPI_MISO, .sclk_io_num = PLACA_SPI_SCLK,
                             .quadwp_io_num = -1, .quadhd_io_num = -1, .max_transfer_sz = 64 };
    if (spi_bus_initialize(PLACA_SPI_HOST, &bus, SPI_DMA_DISABLED) != ESP_OK) return NULL;
    spi_device_interface_config_t dev = { .mode = modo, .clock_speed_hz = hz, .spics_io_num = -1, .queue_size = 1 };
    spi_device_handle_t h = NULL;
    if (spi_bus_add_device(PLACA_SPI_HOST, &dev, &h) != ESP_OK) { spi_bus_free(PLACA_SPI_HOST); return NULL; }
    return h;
}

__attribute__((unused)) static void spi_cerrar(spi_device_handle_t h) {
    spi_bus_remove_device(h);
    spi_bus_free(PLACA_SPI_HOST);
}
#endif

#ifdef PLACA_LORA_CS
static uint8_t lora_leer(spi_device_handle_t h, uint8_t reg) {
    uint8_t tx[2] = { (uint8_t)(reg & 0x7F), 0 }, rx[2] = { 0 };
    spi_transaction_t t = { .length = 16, .tx_buffer = tx, .rx_buffer = rx };
    cs_poner(PLACA_LORA_CS, 0);
    spi_device_polling_transmit(h, &t);
    cs_poner(PLACA_LORA_CS, 1);
    return rx[1];
}

static void cmd_lora(void) {
    if (!cs_listo(PLACA_LORA_CS)) { printf("DIAG lora error=sin_expansor\n"); return; }
    cs_todos_altos();
    spi_device_handle_t h = spi_abrir(0, 1000000);
    if (!h) { printf("DIAG lora error=spi\n"); return; }
    uint8_t ver = lora_leer(h, 0x42);      /* RegVersion: 0x12 en el SX1276 */
    uint8_t opmode = lora_leer(h, 0x01);   /* RegOpMode: bits 2:0 = modo (0 sleep, 1 standby, 3 TX) */
    uint8_t ver2 = lora_leer(h, 0x42);
    spi_cerrar(h);
    printf("DIAG lora reg_version=0x%02X reg_version_2=0x%02X reg_opmode=0x%02X modo=%u\n",
           ver, ver2, opmode, opmode & 0x07);
}
#else
static void cmd_lora(void) { printf("DIAG lora error=la_placa_no_tiene\n"); }
#endif

#ifdef PLACA_TERMO_CS
static void cmd_termo(void) {
    if (!cs_listo(PLACA_TERMO_CS)) { printf("DIAG termo error=sin_expansor\n"); return; }
    cs_todos_altos();
    vTaskDelay(pdMS_TO_TICKS(300));        /* el MAX6675 convierte ~220 ms con el CS en alto */
    spi_device_handle_t h = spi_abrir(0, 1000000);
    if (!h) { printf("DIAG termo error=spi\n"); return; }
    for (int i = 0; i < 3; i++) {
        uint8_t rx[2] = { 0 };
        spi_transaction_t t = { .length = 16, .rxlength = 16, .rx_buffer = rx };
        cs_poner(PLACA_TERMO_CS, 0);
        spi_device_polling_transmit(h, &t);
        cs_poner(PLACA_TERMO_CS, 1);
        uint16_t v = (uint16_t)(rx[0] << 8 | rx[1]);
        /* bit 15 siempre 0, bit 2 = termocupla abierta, bit 1 = id (siempre 0), bits 14:3 = 0,25 °C/LSB */
        printf("DIAG termo i=%d crudo=0x%04X bit15=%u abierta=%u bit1=%u temp_c=%.2f\n",
               i, v, v >> 15, (v >> 2) & 1, (v >> 1) & 1, ((v >> 3) & 0x0FFF) * 0.25);
        vTaskDelay(pdMS_TO_TICKS(300));
    }
    spi_cerrar(h);
}
#else
static void cmd_termo(void) { printf("DIAG termo error=la_placa_no_tiene\n"); }
#endif

/* Nivel de MISO como entrada con pull-up, con cada CS del perfil seleccionado. Solo entrada. */
#if defined(PLACA_SPI_HOST) && defined(PLACA_SPI_CS_TODOS)
static void cmd_miso(void) {
    cs_todos_altos();
    gpio_reset_pin(PLACA_SPI_MISO);
    gpio_set_direction(PLACA_SPI_MISO, GPIO_MODE_INPUT);
    gpio_set_pull_mode(PLACA_SPI_MISO, GPIO_PULLUP_ONLY);
    vTaskDelay(pdMS_TO_TICKS(5));
    printf("DIAG miso ninguno=%d\n", gpio_get_level(PLACA_SPI_MISO));
    static const int cs[] = PLACA_SPI_CS_TODOS;
    static const char *nombres[] = PLACA_SPI_CS_NOMBRES;
    for (size_t i = 0; i < PLACA_SPI_N; i++) {
        if (!cs_listo(cs[i])) { printf("DIAG miso cs=%s error=sin_expansor\n", nombres[i]); continue; }
        cs_poner(cs[i], 0);
        vTaskDelay(pdMS_TO_TICKS(5));
        int v = gpio_get_level(PLACA_SPI_MISO);
        cs_poner(cs[i], 1);
        printf("DIAG miso cs=%s nivel=%d\n", nombres[i], v);
    }
    gpio_set_pull_mode(PLACA_SPI_MISO, GPIO_PULLDOWN_ONLY);
    vTaskDelay(pdMS_TO_TICKS(5));
    printf("DIAG miso ninguno_pulldown=%d\n", gpio_get_level(PLACA_SPI_MISO));
    gpio_reset_pin(PLACA_SPI_MISO);
}
#else
static void cmd_miso(void) { printf("DIAG miso error=la_placa_no_tiene\n"); }
#endif


/* Deja un GPIO fijo en un nivel durante s segundos y lo devuelve a entrada (LED de color fijo). */
static void cmd_fijo(int g, int nivel, int s) {
    if (gpio_reservado(g)) { printf("DIAG fijo gpio=%d error=reservado\n", g); return; }
    gpio_reset_pin(g);
    gpio_set_direction(g, GPIO_MODE_OUTPUT);
    gpio_set_level(g, nivel ? 1 : 0);
    vTaskDelay(pdMS_TO_TICKS(s * 1000));
    gpio_reset_pin(g);
    printf("DIAG fijo gpio=%d nivel=%d s=%d fin=ok\n", g, nivel ? 1 : 0, s);
}

/* Tensión en un GPIO con ADC (solo lectura): n muestras, en mV en el pin (antes de cualquier divisor).
 * Para la batería, el perfil dice el pin y el divisor (bateria.adc_gpio, bateria.divisor). */
/* Un pin de arranque (strapping) se puede leer como entrada analógica sin riesgo una vez que el chip
 * arrancó; los de flash, PSRAM y USB, no. */
static bool pin_de_arranque(int g) {
#if CONFIG_IDF_TARGET_ESP32S3
    return g == 0 || g == 3 || g == 45 || g == 46;
#else
    return g == PLACA_GPIO_BOOT;
#endif
}

static void cmd_adc(int g, int n) {
    adc_unit_t unidad; adc_channel_t canal;
    if ((gpio_reservado(g) && !pin_de_arranque(g)) || adc_oneshot_io_to_channel(g, &unidad, &canal) != ESP_OK) {
        printf("DIAG adc gpio=%d error=sin_adc_o_reservado\n", g); return;
    }
    if (n < 1) n = 1;
    if (n > 256) n = 256;
    adc_oneshot_unit_handle_t u = NULL;
    adc_oneshot_unit_init_cfg_t ucfg = { .unit_id = unidad };
    if (adc_oneshot_new_unit(&ucfg, &u) != ESP_OK) { printf("DIAG adc error=unidad\n"); return; }
    adc_oneshot_chan_cfg_t ccfg = { .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT };
    adc_oneshot_config_channel(u, canal, &ccfg);
    adc_cali_handle_t cal = NULL;
    adc_cali_curve_fitting_config_t kcfg = { .unit_id = unidad, .chan = canal, .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT };
    bool calibrado = adc_cali_create_scheme_curve_fitting(&kcfg, &cal) == ESP_OK;
    long suma_raw = 0, suma_mv = 0; int min = 1 << 30, max = 0;
    for (int i = 0; i < n; i++) {
        int raw = 0, mv = 0;
        adc_oneshot_read(u, canal, &raw);
        if (calibrado) adc_cali_raw_to_voltage(cal, raw, &mv);
        suma_raw += raw; suma_mv += mv;
        if (raw < min) min = raw;
        if (raw > max) max = raw;
        vTaskDelay(1);
    }
    printf("DIAG adc gpio=%d n=%d raw_medio=%ld raw_min=%d raw_max=%d mv_pin=%ld calibrado=%d\n",
           g, n, suma_raw / n, min, max, calibrado ? suma_mv / n : -1L, calibrado ? 1 : 0);
    if (calibrado) adc_cali_delete_scheme_curve_fitting(cal);
    adc_oneshot_del_unit(u);
}

/* Hasta 6 lecturas de 1 byte seguidas, sin pausa: "rdseq 0x18 0x00 0x44 0x01". Solo lectura. */
static void cmd_rdseq(const char *linea) {
    int v[12], n = sscanf(linea, "rdseq %i %i %i %i %i %i %i %i %i %i %i %i", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5],
                          &v[6], &v[7], &v[8], &v[9], &v[10], &v[11]);
    if (n < 2 || n % 2) { printf("DIAG rdseq error=pares_direccion_registro\n"); return; }
    int err[6]; uint8_t d[6] = { 0 };
    for (int i = 0; i < n / 2; i++) err[i] = s_bus.read(s_bus.ctx, (uint8_t)v[2 * i], (uint8_t)v[2 * i + 1], &d[i], 1);
    for (int i = 0; i < n / 2; i++)
        printf("DIAG rdseq i=%d direccion=0x%02X registro=0x%02X err=%d dato=0x%02X\n", i, v[2 * i], v[2 * i + 1], err[i], d[i]);
}

/* ---------- Consola ---------- */

static void diag_todo(void) {
    printf("DIAG inicio firmware=banco-diagnostico-2 placa=%s\n", PLACA_ID);
    diag_chip();
    diag_i2c();
    diag_fxl();
    diag_sensores();
    printf("DIAG fin\n");
}

void app_main(void) {
    consola_iniciar(2048, 512);
    setvbuf(stdin, NULL, _IONBF, 0);

    firmlab_i2c_config_t icfg = { .port = 0, .scl_io = PLACA_I2C_SCL, .sda_io = PLACA_I2C_SDA,
                                  .freq_hz = 100000, .internal_pullups = PLACA_I2C_PULLUPS_INTERNOS };
    esp_err_t err = firmlab_i2c_init(&s_i2c, &icfg);
    printf("DIAG i2c_init err=%s\n", esp_err_to_name(err));
    firmlab_i2c_sensor_bus(&s_i2c, &s_bus);

    vTaskDelay(pdMS_TO_TICKS(1500));   /* da tiempo a que el computador abra el puerto */
    diag_todo();

    char line[96];
    for (;;) {
        printf("DIAG listo\n");
        fflush(stdout);
        if (!fgets(line, sizeof line, stdin)) { vTaskDelay(pdMS_TO_TICKS(50)); continue; }
        int a = 0, b = 0, c = 0;
        char nombre[17] = "";
        if (strncmp(line, "diag", 4) == 0) diag_todo();
        else if (strncmp(line, "sd", 2) == 0) cmd_sd();
        else if (sscanf(line, "blink %d %d", &a, &b) == 2) cmd_blink(a, b);
        else if (sscanf(line, "watch %d %d", &a, &b) == 2) cmd_watch(a, b);
        else if (sscanf(line, "fijo %d %d %d", &a, &b, &c) == 3) cmd_fijo(a, b, c);
        else if (strncmp(line, "fxlregs", 7) == 0) cmd_fxlregs();
        else if (strncmp(line, "fxl", 3) == 0) cmd_fxl();
        else if (sscanf(line, "exp %16s %d %d", nombre, &a, &b) == 3) cmd_exp(nombre, a, b);
        else if (strncmp(line, "crudo", 5) == 0) cmd_crudo();
        else if (strncmp(line, "bmipasos", 8) == 0) cmd_bmi_pasos();
        else if (strncmp(line, "lora", 4) == 0) cmd_lora();
        else if (strncmp(line, "termo", 5) == 0) cmd_termo();
        else if (strncmp(line, "miso", 4) == 0) cmd_miso();
        else if (strncmp(line, "tiempos", 7) == 0) cmd_tiempos(&s_i2c, &s_bus, 100000, PLACA_I2C_PULLUPS_INTERNOS);
        else if (sscanf(line, "rd %i %i %i", &a, &b, &c) == 3) cmd_rd(a, b, c);
        else if (sscanf(line, "adc %d %d", &a, &b) == 2) cmd_adc(a, b);
        else if (sscanf(line, "bmamask %d", &a) == 1) cmd_bma_mascara(a);
        else if (sscanf(line, "bmarepro %d", &a) == 1) cmd_bma_repro(a);
        else if (strncmp(line, "rdseq", 5) == 0) cmd_rdseq(line);
        else if (sscanf(line, "bmmpmu %i %i %d", &a, &b, &c) == 3) cmd_bmm_pmu(&s_i2c, &s_bus, 100000, PLACA_I2C_PULLUPS_INTERNOS, a, b, c);
        else printf("DIAG error=comando_desconocido\n");
    }
}
