# Bloque firmlab-mqtt como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_mqtt.c" "firmlab_mqtt_topic.c"
                       INCLUDE_DIRS "include"
                       REQUIRES mqtt esp_event)
