# SYS-03 – Move without losing steps

The ESP32-S3's version of the systems lab (línea T): the Uno's program (arduino-uno-r3/labs/SYS-03), the
same orders and the same lines on the monitor, with STEP, DIR and ENABLE on GPIO4, GPIO5 and GPIO6. QEMU
tells the device server every edge with its time, and the driver's model
(packages/sim-core/src/systems/step-dir.ts) counts them there. The guided steps are the lesson's (SYS-03).
