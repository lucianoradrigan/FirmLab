/*
 * firmlab_mqtt: publicar y suscribirse a un broker MQTT (Mosquitto en la Pi).
 *
 * Bloque firmlab-mqtt (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componente nebulaedge_mqtt).
 *
 * QoS Y RETAIN
 *     QoS 0: se manda una vez, sin acuse (si se pierde, se perdió). QoS 1: el broker acusa
 *     recibo (PUBACK) y el cliente reintenta hasta recibirlo: llega al menos una vez, a veces
 *     dos. retain: el broker guarda el último mensaje del tópico y se lo entrega a quien se
 *     suscriba después; sirve para la configuración y el estado ("online"), no para la
 *     telemetría.
 *
 * ÚLTIMA VOLUNTAD (LWT)
 *     Al conectar, el nodo le deja al broker un mensaje "offline" retenido en
 *     firmlab/<nodo>/estado. Si el nodo desaparece sin despedirse, el broker lo publica solo.
 *
 * SUSCRIPCIONES QUE SOBREVIVEN A UNA RECONEXIÓN
 *     esp-mqtt se reconecta solo, pero con sesión limpia el broker olvida las suscripciones.
 *     Este bloque las guarda y las repite en cada MQTT_EVENT_CONNECTED. (Nebula Edge perdió
 *     una tarde de pruebas por una suscripción que no se restauraba.)
 */
#ifndef FIRMLAB_MQTT_H
#define FIRMLAB_MQTT_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"
#include "firmlab_mqtt_topic.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef void (*firmlab_mqtt_handler_t)(const char *topic, size_t topic_len, const uint8_t *data, size_t len, void *ctx);

typedef struct {
    const char *uri;    /* "mqtt://192.168.1.10:1883": la IP de la Pi vista desde la red */
    const char *node;   /* nombre del nodo: arma el client id y los tópicos */
} firmlab_mqtt_config_t;

esp_err_t firmlab_mqtt_start(const firmlab_mqtt_config_t *config);
bool firmlab_mqtt_wait_connected(uint32_t timeout_ms);
/* Devuelve el id del mensaje (≥ 0) o -1 si no salió. */
int firmlab_mqtt_publish(const char *topic, const void *data, size_t len, int qos, bool retain);
/* Hasta 8 filtros, cada uno con su manejador (llamado desde la tarea de esp-mqtt: rápido). */
esp_err_t firmlab_mqtt_subscribe(const char *filter, int qos, firmlab_mqtt_handler_t handler, void *ctx);
void firmlab_mqtt_stop(void);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_MQTT_H */
