// Demonstrates commit and reset persistence on a disposable classroom board.
#include <inttypes.h>
#include <stdint.h>
#include "esp_err.h"
#include "esp_log.h"
#include "nvs.h"
#include "nvs_flash.h"

static const char *TAG = "NVS_LAB";

void app_main(void)
{
    // Do not auto-erase the NVS partition on error: investigate first.
    ESP_ERROR_CHECK(nvs_flash_init());
    nvs_handle_t handle;
    ESP_ERROR_CHECK(nvs_open("firmware_lab", NVS_READWRITE, &handle));
    uint32_t boots = 0;
    esp_err_t ret = nvs_get_u32(handle, "boots", &boots);
    if (ret != ESP_OK && ret != ESP_ERR_NVS_NOT_FOUND) {
        ESP_LOGE(TAG, "read error: %s", esp_err_to_name(ret));
        nvs_close(handle);
        return;
    }
    if (boots == UINT32_MAX) {
        ESP_LOGW(TAG, "counter saturated; no increment");
    } else {
        boots++;
        ESP_ERROR_CHECK(nvs_set_u32(handle, "boots", boots));
        ESP_ERROR_CHECK(nvs_commit(handle));
    }
    ESP_LOGI(TAG, "persisted boot counter = %" PRIu32, boots);
    nvs_close(handle);
}
