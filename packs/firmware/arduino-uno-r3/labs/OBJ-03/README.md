# OBJ-03 – Ambient lamp

A FirmLab project lab (Etapa 23): an LDR senses the room; when it gets dark a WS2812 strip fades in and goes through three scenes. Arduino Uno R3 (Arduino AVR); runs in the browser in avr8js.

The same main.cpp is in the three packs (arduino-uno-r3, esp32-arduino and nucleo-g474re-arduino):
its `#if` blocks choose the pins and the hardware routines of each architecture. The guided steps
and the explanation are the lesson's (OBJ-03).
