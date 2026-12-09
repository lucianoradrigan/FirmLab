/* Prueba en el computador de firmlab_mqtt_topic.c (C puro): gcc test/test_topic.c
 * firmlab_mqtt_topic.c -Iinclude && ./a.out. La corre tools/blocks/host-tests.sh. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "firmlab_mqtt_topic.h"

static int matches(const char *filter, const char *topic) {
    return firmlab_mqtt_topic_matches(filter, topic, strlen(topic));
}

int main(void) {
    char buf[64];
    firmlab_mqtt_topic(buf, sizeof buf, "nodo-1", "telemetria");
    assert(strcmp(buf, "firmlab/nodo-1/telemetria") == 0);

    assert(matches("firmlab/nodo-1/telemetria", "firmlab/nodo-1/telemetria"));
    assert(!matches("firmlab/nodo-1/telemetria", "firmlab/nodo-2/telemetria"));
    assert(matches("firmlab/+/telemetria", "firmlab/nodo-2/telemetria"));
    assert(!matches("firmlab/+/telemetria", "firmlab/nodo-2/estado"));
    assert(!matches("firmlab/+", "firmlab/nodo-2/estado"));
    assert(matches("firmlab/#", "firmlab/nodo-2/estado"));
    assert(matches("firmlab/#", "firmlab"));
    assert(matches("#", "firmlab/x"));
    assert(matches("+/+/+", "firmlab/a/b"));
    assert(!matches("firmlab/nodo", "firmlab/nodo-1"));
    assert(!matches("firmlab/nodo-1/telemetria", "firmlab/nodo-1"));
    /* Un "/" inicial es un nivel vacío: "/firmlab/x" no calza con "firmlab/#". */
    assert(!matches("firmlab/#", "/firmlab/x"));
    assert(matches("+/firmlab/x", "/firmlab/x"));
    puts("firmlab-mqtt: topic ok");
    return 0;
}
