/*
 * firmlab_nvs_config.c: ver firmlab_nvs_config.h. Bloque firmlab-nvs-config (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include "firmlab_nvs_config.h"
#include "esp_log.h"
#include "nvs.h"
#include "nvs_flash.h"

static const char *TAG = "firmlab_nvs";
/* El espacio de nombres y la clave: hasta 15 caracteres cada uno. */
#define NAMESPACE "firmlab"
#define KEY_CONFIG "node_cfg"

esp_err_t firmlab_nvs_init(void) {
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        /* La partición está llena o la formateó otra versión de ESP-IDF: se borra y se empieza. */
        ESP_LOGW(TAG, "NVS sin espacio o de otra versión: se borra");
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    return err;
}

esp_err_t firmlab_nvs_config_save(const firmlab_node_config_t *config) {
    nvs_handle_t nvs;
    esp_err_t err = nvs_open(NAMESPACE, NVS_READWRITE, &nvs);
    if (err != ESP_OK) return err;
    err = nvs_set_blob(nvs, KEY_CONFIG, config, sizeof(*config));
    /* Sin commit, el cambio puede quedar en RAM: commit lo escribe en la flash. */
    if (err == ESP_OK) err = nvs_commit(nvs);
    nvs_close(nvs);
    return err;
}

esp_err_t firmlab_nvs_config_load(firmlab_node_config_t *config) {
    nvs_handle_t nvs;
    esp_err_t err = nvs_open(NAMESPACE, NVS_READONLY, &nvs);
    if (err != ESP_OK) return ESP_ERR_NOT_FOUND;
    size_t size = 0;
    err = nvs_get_blob(nvs, KEY_CONFIG, NULL, &size);  /* primero, solo el tamaño */
    if (err == ESP_OK && size != sizeof(*config)) {
        ESP_LOGW(TAG, "config guardada de %u bytes, se esperaban %u: se ignora", (unsigned)size,
                 (unsigned)sizeof(*config));
        err = ESP_ERR_NOT_FOUND;
    }
    if (err == ESP_OK) err = nvs_get_blob(nvs, KEY_CONFIG, config, &size);
    nvs_close(nvs);
    return err == ESP_ERR_NVS_NOT_FOUND ? ESP_ERR_NOT_FOUND : err;
}

esp_err_t firmlab_nvs_config_clear(void) {
    nvs_handle_t nvs;
    esp_err_t err = nvs_open(NAMESPACE, NVS_READWRITE, &nvs);
    if (err != ESP_OK) return err;
    err = nvs_erase_key(nvs, KEY_CONFIG);
    if (err == ESP_OK || err == ESP_ERR_NVS_NOT_FOUND) err = nvs_commit(nvs);
    nvs_close(nvs);
    return err;
}
