#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include "nvs_flash.h"
#include "nvs.h"
#include "esp_err.h"
#include "esp_log.h"

static esp_err_t set_rate(nvs_handle_t h, uint32_t rate) {
    if(rate<10 || rate>1000) return ESP_ERR_INVALID_ARG;
    uint32_t old;
    esp_err_t e=nvs_get_u32(h,"sample_hz",&old);
    if(e==ESP_OK && old==rate) return ESP_OK;
    if(e!=ESP_OK && e!=ESP_ERR_NVS_NOT_FOUND) return e;
    e=nvs_set_u32(h,"sample_hz",rate);
    return e==ESP_OK ? nvs_commit(h) : e;
}
void app_main(void) {
    // Do not automatically erase storage on initialization failure.
    ESP_ERROR_CHECK(nvs_flash_init());
    nvs_handle_t h;
    ESP_ERROR_CHECK(nvs_open("settings",NVS_READWRITE,&h));
    uint32_t rate=100;
    esp_err_t e=nvs_get_u32(h,"sample_hz",&rate);
    if(e==ESP_ERR_NVS_NOT_FOUND) rate=100;
    else ESP_ERROR_CHECK(e);
    if(rate<10 || rate>1000) rate=100;
    ESP_LOGI("settings","boot rate=%lu",(unsigned long)rate);
    ESP_ERROR_CHECK(set_rate(h,200));
    nvs_close(h);
}
