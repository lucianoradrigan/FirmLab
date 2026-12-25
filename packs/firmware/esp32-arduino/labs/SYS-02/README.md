# SYS-02 – Constant speed

The ESP32-S3's version of the systems lab (línea T): the Uno's program (arduino-uno-r3/labs/SYS-02), the
same orders and the same lines on the monitor, with the encoder on GPIO4 and GPIO5 and the motor's PWM on
the LEDC. The motor (packages/sim-core/src/systems/encoder-motor.ts) runs in the device server; QEMU puts
its edges on the pins 5 ms later, each at its own time. The guided steps are the lesson's (SYS-02).
