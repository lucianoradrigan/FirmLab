# H.1/H.2 (sesión con la placa): un lab de sensores de FirmLab (SEN-01…05) tal cual, en la placa
# que se elija, con el registro de transacciones I²C. Se compila con
#   herramientas/compilar.py --firmware labs --placa <id> --lab SEN-02 [--sin-esperas]
# que copia el ejemplo del bloque (el código del lab) junto a un board_pins.h generado del perfil:
# solo cambian los pines. El driver y firmlab-i2c salen sin cambios de FirmLab (montado en
# BANCO_FIRMLAB, solo lectura), salvo en --sin-esperas, que usa la copia sin esperas que arma
# compilar.py con las mismas recetas que tools/wasm/build-drivers.sh de FirmLab.
cmake_minimum_required(VERSION 3.16)
foreach(v BANCO_PLACA_DIR BANCO_FIRMLAB BANCO_BLOQUE BANCO_BLOQUE_DIR)
    if(NOT DEFINED ${v})
        message(FATAL_ERROR "Falta ${v}: compila con herramientas/compilar.py --firmware labs")
    endif()
endforeach()
set(EXTRA_COMPONENT_DIRS
    ${CMAKE_CURRENT_LIST_DIR}/../comun/registro_i2c
    ${BANCO_FIRMLAB}/packs/blocks/firmlab-i2c)
if(NOT BANCO_BLOQUE STREQUAL "firmlab-i2c")
    list(APPEND EXTRA_COMPONENT_DIRS ${BANCO_BLOQUE_DIR})
endif()
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(banco_labs)
