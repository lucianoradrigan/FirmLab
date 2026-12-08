---
title: ¿Simulado o emulado?
summary: La diferencia entre el simulador del navegador y el emulador con el firmware real, y cómo usar cada uno.
---
## Simulado

Un **simulador** es la lógica del lab reescrita para el navegador. Parte al instante, funciona sin conexión y muestra la idea: el LED que se atenúa, los bytes por la UART. No ejecuta tu firmware.

## Emulado

Un **emulador** ejecuta el **firmware real**, compilado desde el C o C++ del lab, en un microcontrolador virtual: QEMU para la ESP32-S3, Renode para la STM32G474 y avr8js para el Arduino Uno. Lo que ves es lo que hace el código, línea por línea, con tus errores incluidos.

El emulador del Arduino Uno corre **en tu navegador**: el servidor solo compila, y el `.hex` corre en tu propio computador, en tiempo real. Un **×1.0** junto al monitor indica que el tiempo simulado va al ritmo del reloj; un número menor indica que el computador está ocupado y el programa corre más lento que en una placa real. Sus labs no tienen modo simulado: el emulador es lo bastante liviano.

Algunos labs de STM32 guardan su resultado en variables en vez de imprimirlo (`lab_adc_raw`, `lab_bme_id`). El monitor las muestra como líneas `[watch]` cada vez que cambian, como la ventana de variables de un depurador.

## Cómo cambiar

Los labs que tienen ambos muestran un selector **Simulado / Emulado** junto a su widget. En **Emulado** puedes editar el código, **compilar y ejecutar**, leer el monitor serie y mirar los pines. Compilar necesita el servidor de la plataforma (`make web`); sin él, el selector explica qué falta.

## Qué cubren los emuladores

La página de cada placa dice qué periféricos modela el emulador y cuáles aún no se pueden observar. Entradas que puedes manejar mientras corre: el botón BOOT de la ESP32-S3; el botón B1 de la Nucleo (que entra a una interrupción) y un potenciómetro en A0; y en el Uno, un botón en D2 y un potenciómetro en A0.
