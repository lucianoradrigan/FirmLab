# Bloque bmm350 como componente de ESP-IDF. Depende del bloque firmlab-i2c (sensor_bus.h).
idf_component_register(SRCS "bmm350.c"
                       INCLUDE_DIRS "include"
                       REQUIRES firmlab-i2c)
