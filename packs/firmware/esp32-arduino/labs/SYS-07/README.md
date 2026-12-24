# SYS-07 – Arm the ESC

The ESP32-S3's version of the systems lab (línea T): the same orders and the same lines on the monitor
as arduino-uno-r3/labs/SYS-07, with the LEDC peripheral in place of the Servo library. In QEMU the pulse
reaches the page as a frequency and a duty, and the model of the ESC and its motor
(packages/sim-core/src/systems/esc.ts) runs in the page. The guided steps are the lesson's (SYS-07).
