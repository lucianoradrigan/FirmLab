# Bloque firmlab-nvs-config como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_nvs_config.c"
                       INCLUDE_DIRS "include"
                       REQUIRES nvs_flash)
