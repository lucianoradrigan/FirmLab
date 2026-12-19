# Validación del LED RGB de la IM-V2 con el componente imv2_led que entregó el dueño (2026-12-17),
# copiado tal cual en components/imv2_led; main/main.c es su example/main.c sin cambios.
# idf.py set-target esp32s3 && idf.py build
cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(imv2_led_prueba)
