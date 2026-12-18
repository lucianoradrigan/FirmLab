# OBJ-04 – Keypad lock

A FirmLab project lab (Etapa 23): a 4×4 keypad takes the code, a passive buzzer confirms each key and a servo is the latch; three wrong codes lock it for 10 s. ESP32-S3 DevKitC-1 and IM-V2 (Arduino-ESP32); compile only.

The same main.cpp is in the three packs (arduino-uno-r3, esp32-arduino and nucleo-g474re-arduino):
its `#if` blocks choose the pins and the hardware routines of each architecture. The guided steps
and the explanation are the lesson's (OBJ-04).
