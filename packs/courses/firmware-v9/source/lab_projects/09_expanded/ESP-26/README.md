# NVS persistent configuration and safe defaults

Store a bounded sample-rate setting in nonvolatile memory, without writing on every acquisition cycle.

Hardware:
- Hardware: ESP32-S3 DevKit with default NVS partition
- Setting: sample_hz unsigned integer, allowed range 10 through 1000
- Validation: Serial monitor and reboot; no secrets stored in this lab

Steps:
1. Build and flash. The first boot loads 100 Hz if the key is absent.
2. Change the compile-time requested value in the example and reflash without erasing NVS.
3. Reboot and inspect the persisted value.
4. Experiment with an out-of-range request and confirm rejection.

source $IDF_PATH/export.sh
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor

First boot on erased storage should print 100; the next boot should print 200. Record any partition or initialization errors. Flashing an application alone normally retains NVS but verify the selected flash procedure.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.
