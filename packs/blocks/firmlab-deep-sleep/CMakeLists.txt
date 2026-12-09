# Bloque firmlab-deep-sleep como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_deep_sleep.c"
                       INCLUDE_DIRS "include"
                       REQUIRES esp_hw_support esp_driver_gpio)
