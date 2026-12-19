set(extra_requires)
if(DEFINED ENV{BANCO_REGISTRO})
    list(APPEND extra_requires registro_i2c)
endif()
idf_component_register(SRCS "main.c" "tiempos.c"
                       INCLUDE_DIRS "."
                       REQUIRES banco_placa firmlab-i2c fxl6408 bme688 bmi270 bmm350 firmlab-sdcard
                                esp_driver_gpio esp_driver_spi esp_adc esp_psram esp_system esp_timer spi_flash esp_rom ${extra_requires})
