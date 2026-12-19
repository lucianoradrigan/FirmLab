# Firmware de captura del banco (Parte B.3), para la placa que se elija.
# Se compila con herramientas/compilar.py --firmware captura --placa <id>, que genera de
# placas/<id>/placa.json los pines (placa_gen.h) y el sdkconfig de esa placa.
# firmlab-i2c y bme688 salen tal cual de vendor/firmlab (42c3522); bmi270 y bmm350 son copias
# con cambios marcados [banco] en firmware/bloques (ver firmware/bloques/CAMBIOS.md).
cmake_minimum_required(VERSION 3.16)
if(NOT DEFINED BANCO_PLACA_DIR)
    message(FATAL_ERROR "Falta la placa: compila con herramientas/compilar.py --firmware captura --placa <id>")
endif()
set(EXTRA_COMPONENT_DIRS
    ${CMAKE_CURRENT_LIST_DIR}/../comun/banco_placa
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/firmlab-i2c
    ${CMAKE_CURRENT_LIST_DIR}/../../vendor/firmlab/packs/blocks/bme688
    ${CMAKE_CURRENT_LIST_DIR}/../bloques/bmi270
    ${CMAKE_CURRENT_LIST_DIR}/../bloques/bmm350)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(banco_captura)
