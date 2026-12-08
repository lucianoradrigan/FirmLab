// Controlled queue-overload exercise; not a physical sensor measurement.
#include <stdint.h>
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"

static const char *TAG = "PIPELINE";
static QueueHandle_t sample_queue;

typedef struct {
    uint32_t sequence;
    int64_t timestamp_us;
} sample_t;

static void producer(void *arg)
{
    TickType_t last = xTaskGetTickCount();
    const TickType_t period = pdMS_TO_TICKS(20);
    configASSERT(period > 0);
    uint32_t seq = 0;
    uint32_t lost = 0;
    for (;;) {
        sample_t s = { .sequence = seq++, .timestamp_us = esp_timer_get_time() };
        if (xQueueSend(sample_queue, &s, 0) != pdTRUE) lost++;
        // This log is outside the critical acquisition path in a real design.
        if ((seq % 100U) == 0) ESP_LOGI(TAG, "produced=%lu lost=%lu",
            (unsigned long)seq, (unsigned long)lost);
        vTaskDelayUntil(&last, period);
    }
}

static void consumer(void *arg)
{
    sample_t s;
    for (;;) {
        if (xQueueReceive(sample_queue, &s, pdMS_TO_TICKS(1000)) == pdTRUE) {
            ESP_LOGI(TAG, "consumed seq=%lu t=%lld us",
                (unsigned long)s.sequence, (long long)s.timestamp_us);
            vTaskDelay(pdMS_TO_TICKS(80)); // deliberately slower than producer
        }
    }
}

void app_main(void)
{
    sample_queue = xQueueCreate(32, sizeof(sample_t));
    configASSERT(sample_queue != NULL);
    BaseType_t ok = xTaskCreate(producer, "producer", 4096, NULL, 5, NULL);
    configASSERT(ok == pdPASS);
    ok = xTaskCreate(consumer, "consumer", 4096, NULL, 4, NULL);
    configASSERT(ok == pdPASS);
}
