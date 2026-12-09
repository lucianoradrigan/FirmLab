/*
 * firmlab_sdcard.c: ver firmlab_sdcard.h. Bloque firmlab-sdcard (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <stdarg.h>
#include <string.h>
#include <unistd.h>
#include "firmlab_sdcard.h"
#include "driver/sdspi_host.h"
#include "esp_log.h"
#include "esp_vfs_fat.h"
#include "sdmmc_cmd.h"

static const char *TAG = "firmlab_sdcard";

static sdmmc_card_t *s_card = NULL;
static firmlab_sdcard_config_t s_config;

esp_err_t firmlab_sdcard_mount(const firmlab_sdcard_config_t *config) {
    if (config == NULL || (config->cs_io < 0 && config->set_cs == NULL)) {
        return ESP_ERR_INVALID_ARG;
    }
    if (s_card != NULL) {
        return ESP_OK;
    }
    s_config = *config;

    const spi_bus_config_t bus = {
        .mosi_io_num = config->mosi_io,
        .miso_io_num = config->miso_io,
        .sclk_io_num = config->sclk_io,
        .quadwp_io_num = -1,
        .quadhd_io_num = -1,
        .max_transfer_sz = 4096,
    };
    esp_err_t err = spi_bus_initialize(config->host, &bus, SDSPI_DEFAULT_DMA);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "bus SPI: %s", esp_err_to_name(err));
        return err;
    }

    sdmmc_host_t host = SDSPI_HOST_DEFAULT();
    host.slot = config->host;
    if (config->max_freq_khz > 0) {
        host.max_freq_khz = config->max_freq_khz;
    }
    sdspi_device_config_t slot = SDSPI_DEVICE_CONFIG_DEFAULT();
    slot.host_id = config->host;
    if (config->cs_io >= 0) {
        slot.gpio_cs = config->cs_io;
    } else {
        /* CS externo: SDSPI no lo toca y queda abajo toda la sesión. */
        slot.gpio_cs = SDSPI_SLOT_NO_CS;
        config->set_cs(config->cs_ctx, false);
    }

    const esp_vfs_fat_sdmmc_mount_config_t mount = {
        .format_if_mount_failed = false,
        .max_files = 4,
        .allocation_unit_size = 16 * 1024,
    };
    err = esp_vfs_fat_sdspi_mount(config->mount_point, &host, &slot, &mount, &s_card);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "no se pudo montar la tarjeta: %s", esp_err_to_name(err));
        if (config->cs_io < 0) config->set_cs(config->cs_ctx, true);
        spi_bus_free(config->host);
        s_card = NULL;
        return err;
    }
    sdmmc_card_print_info(stdout, s_card);
    return ESP_OK;
}

esp_err_t firmlab_sdcard_unmount(void) {
    if (s_card == NULL) {
        return ESP_OK;
    }
    /* Cerrar la FAT antes de cortar la energía (por ejemplo, antes del deep sleep): si no, el
     * sistema de archivos queda marcado como "sucio". */
    esp_err_t err = esp_vfs_fat_sdcard_unmount(s_config.mount_point, s_card);
    s_card = NULL;
    if (s_config.cs_io < 0) s_config.set_cs(s_config.cs_ctx, true);
    spi_bus_free(s_config.host);
    return err;
}

bool firmlab_sdcard_mounted(void) {
    return s_card != NULL;
}

esp_err_t firmlab_csv_open(firmlab_csv_t *csv, const char *path, const char *header) {
    csv->file = fopen(path, "a");
    if (csv->file == NULL) {
        return ESP_FAIL;
    }
    /* Posición al final del archivo: 0 = recién creado, le toca el encabezado. */
    if (ftell(csv->file) == 0 && header != NULL) {
        fprintf(csv->file, "%s\n", header);
        fflush(csv->file);
    }
    return ESP_OK;
}

esp_err_t firmlab_csv_append(firmlab_csv_t *csv, const char *fmt, ...) {
    if (csv->file == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    va_list args;
    va_start(args, fmt);
    int n = vfprintf(csv->file, fmt, args);
    va_end(args);
    fputc('\n', csv->file);
    /* fflush() vacía el buffer de la libc; fsync() le pide a la FAT que escriba en la tarjeta. */
    fflush(csv->file);
    fsync(fileno(csv->file));
    return n < 0 ? ESP_FAIL : ESP_OK;
}

void firmlab_csv_close(firmlab_csv_t *csv) {
    if (csv->file != NULL) {
        fclose(csv->file);
        csv->file = NULL;
    }
}
