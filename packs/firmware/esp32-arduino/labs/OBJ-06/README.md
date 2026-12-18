# OBJ-06 – Door alarm

A FirmLab project lab (Etapa 23): a door contact, a siren on a passive buzzer, a relay and a notice over the network (serial to a gateway, or ESP-NOW on an ESP32). ESP32-S3 DevKitC-1 and IM-V2 (Arduino-ESP32); compile only.

The same main.cpp is in the three packs (arduino-uno-r3, esp32-arduino and nucleo-g474re-arduino):
its `#if` blocks choose the pins and the hardware routines of each architecture. The guided steps
and the explanation are the lesson's (OBJ-06).
