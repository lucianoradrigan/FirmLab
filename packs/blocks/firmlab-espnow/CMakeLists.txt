# Bloque firmlab-espnow como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_espnow.c"
                       INCLUDE_DIRS "include"
                       REQUIRES esp_wifi esp_netif esp_event)
