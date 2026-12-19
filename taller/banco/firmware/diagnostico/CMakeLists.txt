# Firmware de diagnóstico del banco (Parte B.2), para la placa que se elija.
# Se compila con herramientas/compilar.py --firmware diagnostico --placa <id>.
# Usa los bloques de FirmLab sin copiarlos: vendor/firmlab fijo en 42c3522.
cmake_minimum_required(VERSION 3.16)
if(NOT DEFINED BANCO_PLACA_DIR)
    message(FATAL_ERROR "Falta la placa: compila con herramientas/compilar.py --firmware diagnostico --placa <id>")
endif()
set(EXTRA_COMPONENT_DIRS
    ${CMAKE_CURRENT_LIST_DIR}/../comun/banco_placa
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/firmlab-i2c
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/fxl6408
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/bme688
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/bmi270
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/bmm350
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/firmlab-sdcard)
# compilar.py --registro: cada transacción I²C sale por la consola (@I2C,…), como en firmware/labs.
if(DEFINED ENV{BANCO_REGISTRO})
    list(APPEND EXTRA_COMPONENT_DIRS ${CMAKE_CURRENT_LIST_DIR}/../comun/registro_i2c)
endif()
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(banco_diagnostico)
