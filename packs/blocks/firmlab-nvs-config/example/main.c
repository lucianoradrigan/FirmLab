/* Ejemplo mínimo del bloque firmlab-nvs-config: cuenta los arranques en la configuración. */
#include <stdio.h>
#include <string.h>
#include "firmlab_nvs_config.h"

void app_main(void) {
    if (firmlab_nvs_init() != ESP_OK) return;
    firmlab_node_config_t config;
    if (firmlab_nvs_config_load(&config) != ESP_OK) {
        memset(&config, 0, sizeof config);
        config.send_interval_ms = 1000;
        strcpy(config.topic, "firmlab/nodo-1/telemetria");
        printf("Sin configuración guardada: valores por defecto\n");
    }
    config.version++;
    printf("Configuración versión %lu, tópico %s\n", (unsigned long)config.version, config.topic);
    firmlab_nvs_config_save(&config);
}
