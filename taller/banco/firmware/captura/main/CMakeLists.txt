idf_component_register(SRCS "main.c"
                       INCLUDE_DIRS "."
                       REQUIRES banco_placa firmlab-i2c bme688 bmi270 bmm350 esp_timer)
