# Registro de transacciones I²C (H.1): envuelve firmlab_i2c_sensor_bus() y i2c_master_probe() con
# --wrap del enlazador. El código del lab no cambia; basta con enlazar este componente.
idf_component_register(SRCS "registro_i2c.c"
                       INCLUDE_DIRS "."
                       REQUIRES firmlab-i2c esp_driver_i2c esp_timer freertos)
target_link_libraries(${COMPONENT_LIB} INTERFACE "-Wl,--wrap=firmlab_i2c_sensor_bus" "-Wl,--wrap=i2c_master_probe")
# Que el enlazador no descarte el módulo: nadie llama a sus funciones por nombre.
target_link_libraries(${COMPONENT_LIB} INTERFACE "-u __wrap_firmlab_i2c_sensor_bus")
