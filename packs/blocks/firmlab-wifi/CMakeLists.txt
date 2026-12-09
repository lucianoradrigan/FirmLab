# Bloque firmlab-wifi como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_wifi.c"
                       INCLUDE_DIRS "include"
                       REQUIRES esp_wifi esp_netif esp_event esp_timer)
