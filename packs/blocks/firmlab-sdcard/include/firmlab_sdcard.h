/*
 * firmlab_sdcard: una microSD por SPI montada como FAT, y un registro en CSV.
 *
 * Bloque firmlab-sdcard (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componentes nebulaedge_microsd y
 * nebulaedge_sdstorage).
 *
 * EL CHIP SELECT
 *     Lo normal es un GPIO (cs_io). Pero en una placa sin GPIO libres el CS puede salir por un
 *     expansor I²C (bloque fxl6408): entonces cs_io = -1 y la aplicación entrega set_cs(), que
 *     este bloque llama para bajar el CS al montar y subirlo al desmontar. Mientras la tarjeta
 *     está montada, el CS queda abajo: moverlo por I²C en cada transferencia sería lentísimo.
 *     Eso solo funciona si la SD es el ÚNICO dispositivo en ese bus SPI.
 *
 * NUNCA FORMATEA SOLO
 *     format_if_mount_failed queda en false: una tarjeta que no monta por un contacto flojo no
 *     debe perder sus datos. Para formatear, que lo decida una persona.
 *
 * CSV
 *     Una línea por medición, con encabezado, y fflush() después de cada línea: si se corta la
 *     energía se pierde a lo más la línea en curso, no el archivo.
 */
#ifndef FIRMLAB_SDCARD_H
#define FIRMLAB_SDCARD_H

#include <stdbool.h>
#include <stdio.h>
#include "driver/spi_common.h"
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    spi_host_device_t host;   /* SPI2_HOST o SPI3_HOST */
    int mosi_io;
    int miso_io;
    int sclk_io;
    int cs_io;                /* GPIO del chip select, o -1 si lo maneja set_cs */
    void (*set_cs)(void *ctx, bool level);   /* solo con cs_io = -1 */
    void *cs_ctx;
    int max_freq_khz;         /* 20000 con CS por GPIO; 4000 o menos con CS por expansor */
    const char *mount_point;  /* por ejemplo "/sdcard" */
} firmlab_sdcard_config_t;

esp_err_t firmlab_sdcard_mount(const firmlab_sdcard_config_t *config);
esp_err_t firmlab_sdcard_unmount(void);
bool firmlab_sdcard_mounted(void);

/* Un archivo CSV abierto para agregar líneas. */
typedef struct {
    FILE *file;
} firmlab_csv_t;

/* Abre (o crea) `path` para agregar; si está vacío escribe `header` como primera línea. */
esp_err_t firmlab_csv_open(firmlab_csv_t *csv, const char *path, const char *header);
/* Agrega una línea con formato printf (sin el salto de línea) y la baja a la tarjeta. */
esp_err_t firmlab_csv_append(firmlab_csv_t *csv, const char *fmt, ...);
void firmlab_csv_close(firmlab_csv_t *csv);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_SDCARD_H */
