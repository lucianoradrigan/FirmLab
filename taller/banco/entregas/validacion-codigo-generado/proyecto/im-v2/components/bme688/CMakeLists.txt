# Bloque bme688 como componente de ESP-IDF. Depende del bloque firmlab-i2c (sensor_bus.h).
idf_component_register(SRCS "bme688.c"
                       INCLUDE_DIRS "include"
                       REQUIRES firmlab-i2c)
