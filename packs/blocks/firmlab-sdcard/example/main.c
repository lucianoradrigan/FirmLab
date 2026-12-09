/* Ejemplo mínimo del bloque firmlab-sdcard: diez lecturas inventadas a un CSV. */
#include <unistd.h>
#include "firmlab_sdcard.h"
#include "board_pins.h"

void app_main(void) {
    const firmlab_sdcard_config_t config = {
        .host = SPI2_HOST, .mosi_io = BOARD_SD_MOSI, .miso_io = BOARD_SD_MISO,
        .sclk_io = BOARD_SD_SCLK, .cs_io = BOARD_SD_CS, .max_freq_khz = 20000,
        .mount_point = "/sdcard",
    };
    if (firmlab_sdcard_mount(&config) != ESP_OK) return;
    firmlab_csv_t csv;
    if (firmlab_csv_open(&csv, "/sdcard/lecturas.csv", "seq,temperatura_c") == ESP_OK) {
        for (int seq = 0; seq < 10; seq++) {
            firmlab_csv_append(&csv, "%d,%d.%d", seq, 21 + seq / 4, seq % 10);
        }
        firmlab_csv_close(&csv);
    }
    firmlab_sdcard_unmount();
}
