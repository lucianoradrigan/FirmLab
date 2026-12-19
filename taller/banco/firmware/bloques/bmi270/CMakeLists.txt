# Bloque bmi270 como componente de ESP-IDF. Depende del bloque firmlab-i2c (sensor_bus.h).
idf_component_register(SRCS "bmi270.c"
                       INCLUDE_DIRS "include"
                       REQUIRES firmlab-i2c)
