# Bloque firmlab-udp como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_udp.c"
                       INCLUDE_DIRS "include"
                       REQUIRES lwip)
