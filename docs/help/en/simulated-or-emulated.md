---
title: Simulated or emulated?
summary: The difference between the browser simulator and the real-firmware emulator, and how to run each.
---
## Simulated

A **simulator** is the lab's logic rewritten for the browser. It starts instantly, works offline and shows the idea: the LED fading, the bytes on the UART. It does not run your firmware.

## Emulated

An **emulator** runs the **real firmware**, compiled from the lab's C or C++, on a virtual microcontroller: QEMU for the ESP32-S3, Renode for the STM32G474, and avr8js for the Arduino Uno. What you see is what the code does, line by line, including your mistakes.

The Arduino Uno's emulator runs **in your browser**: the server only compiles the code, and the `.hex` runs on your own computer, in real time. A **×1.0** next to the monitor means simulated time keeps up with the clock; a smaller number means the computer is busy and the program runs slower than on a real board. Its labs have no simulated mode: the emulator is light enough.

Some STM32 labs keep their result in variables instead of printing it (`lab_adc_raw`, `lab_bme_id`). The monitor shows those as `[watch]` lines each time they change, the way a debugger's watch window would.

## How to switch

Labs that support both show a **Simulated / Emulated** switch next to their widget. In **Emulated** you can edit the code, **compile and run**, read the serial monitor and watch the pins. Compiling needs the platform's server (`make web`); without it the switch explains what is missing.

## What the emulators cover

Each board's page lists which peripherals the emulator models and which are not observable yet. Inputs you can drive while it runs: the ESP32-S3's BOOT button, the Nucleo's B1 button (it runs an interrupt) and a potentiometer on A0, and on the Uno a button on D2 and a potentiometer on A0.
