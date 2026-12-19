idf_component_register(SRCS "app_main.c"
                       INCLUDE_DIRS "."
                       REQUIRES esp_driver_gpio firmlab-i2c bme688 bmi270 bmm350)
