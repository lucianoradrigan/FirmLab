# El main.c del lab y el board_pins.h de la placa viven juntos en ${BANCO_PLACA_DIR}/lab: así el
# #include "board_pins.h" del ejemplo encuentra el de la placa y no el de la DevKitC.
# El bloque llega también por el entorno: ESP-IDF lee los REQUIRES en una pasada aparte, que no
# ve las variables -D del proyecto.
set(reqs firmlab-i2c registro_i2c freertos)
if(NOT "$ENV{BANCO_BLOQUE}" STREQUAL "" AND NOT "$ENV{BANCO_BLOQUE}" STREQUAL "firmlab-i2c")
    list(APPEND reqs $ENV{BANCO_BLOQUE})
endif()
idf_component_register(SRCS "${BANCO_PLACA_DIR}/lab/main.c"
                       INCLUDE_DIRS "${BANCO_PLACA_DIR}/lab"
                       REQUIRES ${reqs})
