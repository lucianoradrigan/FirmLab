/*
 * firmlab_mqtt_topic.c: ver firmlab_mqtt_topic.h. C puro, sin ESP-IDF. Bloque firmlab-mqtt
 * (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <stdio.h>
#include "firmlab_mqtt_topic.h"

int firmlab_mqtt_topic(char *buf, size_t size, const char *node, const char *stream) {
    return snprintf(buf, size, FIRMLAB_TOPIC_ROOT "/%s/%s", node, stream);
}

bool firmlab_mqtt_topic_matches(const char *filter, const char *topic, size_t topic_len) {
    size_t t = 0;
    const char *f = filter;
    while (*f) {
        if (f[0] == '#') {
            /* "#" vale por cero o más niveles, pero solo si es el último del filtro. */
            return f[1] == '\0';
        }
        if (f[0] == '+') {
            /* "+" consume un nivel completo del tópico, hasta la próxima "/". */
            while (t < topic_len && topic[t] != '/') t++;
            f++;
        } else {
            /* Un nivel literal: carácter por carácter hasta la "/". */
            while (*f && *f != '/') {
                if (t >= topic_len || topic[t] != *f) return false;
                t++;
                f++;
            }
        }
        if (*f == '/') {
            /* "a/#" también calza con "a": el nivel padre. */
            if (t == topic_len && f[1] == '#' && f[2] == '\0') return true;
            if (t >= topic_len || topic[t] != '/') return false;
            t++;
            f++;
        }
    }
    return t == topic_len;
}
