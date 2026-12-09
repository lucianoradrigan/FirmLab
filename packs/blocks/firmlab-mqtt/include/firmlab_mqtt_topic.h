/*
 * firmlab_mqtt_topic.h: tópicos MQTT y comodines, en C puro (se prueba en el computador).
 *
 * Bloque firmlab-mqtt (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (nebulaedge_mqtt_topics.h).
 *
 * DISEÑO DE TÓPICOS
 *     Un tópico es un camino separado por "/": firmlab/<nodo>/<flujo>, por ejemplo
 *     firmlab/nodo-1/telemetria. Así un suscriptor elige con comodines:
 *         firmlab/nodo-1/#        todo lo del nodo 1 ("#" = el resto, solo al final)
 *         firmlab/+/telemetria    la telemetría de todos los nodos ("+" = un nivel)
 *     Sin "/" al principio: un tópico que empieza con "/" tiene un primer nivel vacío, una
 *     fuente clásica de suscripciones que no reciben nada.
 */
#ifndef FIRMLAB_MQTT_TOPIC_H
#define FIRMLAB_MQTT_TOPIC_H

#include <stdbool.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FIRMLAB_TOPIC_ROOT "firmlab"

/* Escribe firmlab/<node>/<stream> en buf. Devuelve lo mismo que snprintf. */
int firmlab_mqtt_topic(char *buf, size_t size, const char *node, const char *stream);

/* true si `topic` (de largo topic_len, sin '\0' obligatorio) calza con el filtro `filter`, que
 * puede tener "+" (un nivel completo) y "#" (todo lo que sigue, solo como último nivel). */
bool firmlab_mqtt_topic_matches(const char *filter, const char *topic, size_t topic_len);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_MQTT_TOPIC_H */
