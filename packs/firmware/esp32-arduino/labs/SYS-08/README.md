# SYS-08 – The arm that draws

The ESP32-S3's version of the systems lab (línea T): the Uno's program (arduino-uno-r3/labs/SYS-08), the same
orders and the same lines on the monitor, on GPIO8 (SDA) and GPIO9 (SCL), in QEMU. The PCA9685 and the arm
behind it (packages/sim-core/src/systems/arm.ts) run in the device server, on the emulator's clock. The
guided steps are the lesson's (SYS-08).
