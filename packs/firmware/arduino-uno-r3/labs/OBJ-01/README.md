# OBJ-01 – Parking barrier

A FirmLab project lab (Etapa 23): an HC-SR04 watches the entrance and a servo raises the barrier while a car waits, with hysteresis. Arduino Uno R3 (Arduino AVR); runs in the browser in avr8js.

The same main.cpp is in the three packs (arduino-uno-r3, esp32-arduino and nucleo-g474re-arduino):
its `#if` blocks choose the pins and the hardware routines of each architecture. The guided steps
and the explanation are the lesson's (OBJ-01).
