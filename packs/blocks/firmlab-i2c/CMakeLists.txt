# Bloque firmlab-i2c como componente de ESP-IDF: cópialo a components/ de tu proyecto.
idf_component_register(SRCS "firmlab_i2c.c"
                       INCLUDE_DIRS "include"
                       REQUIRES esp_driver_i2c)
