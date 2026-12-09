# Bloque firmlab-tcp como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_tcp.c"
                       INCLUDE_DIRS "include"
                       REQUIRES lwip)
