/*
 * firmlab_ble_config.c: ver firmlab_ble_config.h. Bloque firmlab-ble-config (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <string.h>
#include "firmlab_ble_config.h"
#include "esp_log.h"
#include "host/ble_hs.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"

static const char *TAG = "firmlab_ble";

/* Los mismos UUID del header, en bytes y al revés (NimBLE los guarda little-endian). */
static const ble_uuid128_t SERVICE_UUID =
    BLE_UUID128_INIT(0x90, 0x7a, 0x1b, 0x6c, 0x2f, 0x3d, 0x51, 0x9a, 0x7e, 0x4b, 0x2b, 0x8c, 0x01, 0x00, 0x3e, 0x6f);
static const ble_uuid128_t CONFIG_UUID =
    BLE_UUID128_INIT(0x90, 0x7a, 0x1b, 0x6c, 0x2f, 0x3d, 0x51, 0x9a, 0x7e, 0x4b, 0x2b, 0x8c, 0x02, 0x00, 0x3e, 0x6f);
static const ble_uuid128_t ACK_UUID =
    BLE_UUID128_INIT(0x90, 0x7a, 0x1b, 0x6c, 0x2f, 0x3d, 0x51, 0x9a, 0x7e, 0x4b, 0x2b, 0x8c, 0x03, 0x00, 0x3e, 0x6f);

static firmlab_ble_config_handler_t s_handler;
static void *s_ctx;
static uint16_t s_ack_handle;
static uint16_t s_conn = BLE_HS_CONN_HANDLE_NONE;
static uint8_t s_ack[64];
static uint16_t s_ack_len;
static uint8_t s_addr_type;
static char s_name[24];

static void advertise(void);

static int on_access(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg) {
    (void)conn;
    (void)attr;
    (void)arg;
    if (ctxt->op == BLE_GATT_ACCESS_OP_WRITE_CHR) {
        uint8_t buf[128];
        uint16_t len = 0;
        /* El valor llega en una cadena de mbufs: se aplana en un buffer. */
        if (ble_hs_mbuf_to_flat(ctxt->om, buf, sizeof buf, &len) != 0) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
        if (s_handler) s_handler(buf, len, s_ctx);
        return 0;
    }
    if (ctxt->op == BLE_GATT_ACCESS_OP_READ_CHR) {
        return os_mbuf_append(ctxt->om, s_ack, s_ack_len) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
    }
    return BLE_ATT_ERR_UNLIKELY;
}

static const struct ble_gatt_svc_def SERVICES[] = {
    {
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = &SERVICE_UUID.u,
        .characteristics = (struct ble_gatt_chr_def[]){
            {.uuid = &CONFIG_UUID.u, .access_cb = on_access, .flags = BLE_GATT_CHR_F_WRITE},
            {.uuid = &ACK_UUID.u, .access_cb = on_access, .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_NOTIFY,
             .val_handle = &s_ack_handle},
            {0},
        },
    },
    {0},
};

static int on_gap(struct ble_gap_event *event, void *arg) {
    (void)arg;
    switch (event->type) {
        case BLE_GAP_EVENT_CONNECT:
            if (event->connect.status == 0) {
                s_conn = event->connect.conn_handle;
                ESP_LOGI(TAG, "cliente conectado");
            } else {
                advertise();
            }
            break;
        case BLE_GAP_EVENT_DISCONNECT:
            s_conn = BLE_HS_CONN_HANDLE_NONE;
            ESP_LOGI(TAG, "cliente desconectado: se vuelve a anunciar");
            advertise();
            break;
        case BLE_GAP_EVENT_ADV_COMPLETE:
            advertise();
            break;
        default:
            break;
    }
    return 0;
}

static void advertise(void) {
    struct ble_hs_adv_fields fields = {0};
    fields.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP;
    fields.name = (const uint8_t *)s_name;
    fields.name_len = (uint8_t)strlen(s_name);
    fields.name_is_complete = 1;
    ble_gap_adv_set_fields(&fields);
    /* El UUID del servicio (18 bytes) va en la respuesta al escaneo: no cabe junto al nombre en
     * los 31 bytes del anuncio. */
    struct ble_hs_adv_fields rsp = {0};
    rsp.uuids128 = &SERVICE_UUID;
    rsp.num_uuids128 = 1;
    rsp.uuids128_is_complete = 1;
    ble_gap_adv_rsp_set_fields(&rsp);
    struct ble_gap_adv_params params = {.conn_mode = BLE_GAP_CONN_MODE_UND, .disc_mode = BLE_GAP_DISC_MODE_GEN};
    ble_gap_adv_start(s_addr_type, NULL, BLE_HS_FOREVER, &params, on_gap, NULL);
}

static void on_sync(void) {
    ble_hs_id_infer_auto(0, &s_addr_type);
    advertise();
}

static void host_task(void *param) {
    (void)param;
    nimble_port_run();   /* vuelve recién con nimble_port_stop() */
    nimble_port_freertos_deinit();
}

esp_err_t firmlab_ble_config_start(const char *device_name, firmlab_ble_config_handler_t handler, void *ctx) {
    s_handler = handler;
    s_ctx = ctx;
    strncpy(s_name, device_name, sizeof s_name - 1);
    esp_err_t err = nimble_port_init();
    if (err != ESP_OK) return err;
    ble_hs_cfg.sync_cb = on_sync;
    ble_svc_gap_init();
    ble_svc_gatt_init();
    if (ble_gatts_count_cfg(SERVICES) != 0 || ble_gatts_add_svcs(SERVICES) != 0) return ESP_FAIL;
    ble_svc_gap_device_name_set(s_name);
    nimble_port_freertos_init(host_task);
    return ESP_OK;
}

esp_err_t firmlab_ble_config_ack(const uint8_t *data, size_t len) {
    if (len > sizeof s_ack) return ESP_ERR_INVALID_SIZE;
    memcpy(s_ack, data, len);
    s_ack_len = (uint16_t)len;
    if (s_conn == BLE_HS_CONN_HANDLE_NONE) return ESP_OK;
    struct os_mbuf *om = ble_hs_mbuf_from_flat(s_ack, s_ack_len);
    return ble_gatts_notify_custom(s_conn, s_ack_handle, om) == 0 ? ESP_OK : ESP_FAIL;
}

void firmlab_ble_config_stop(void) {
    if (nimble_port_stop() == 0) nimble_port_deinit();
}
