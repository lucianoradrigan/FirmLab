# Bloque firmlab-sdcard como componente de ESP-IDF.
idf_component_register(SRCS "firmlab_sdcard.c"
                       INCLUDE_DIRS "include"
                       REQUIRES esp_driver_sdspi esp_driver_spi fatfs sdmmc vfs)
