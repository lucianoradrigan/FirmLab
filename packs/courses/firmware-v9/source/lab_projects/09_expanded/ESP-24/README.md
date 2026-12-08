# GPTimer hardware tick and task notification

Use the hardware timer as a periodic event source; distinguish its trigger from application response.

Hardware:
- Hardware: ESP32-S3, optional GPIO5 output marker and 3.3 V analyzer
- Timer: 1 MHz resolution, 1000 ticks per alarm, auto reload
- Software: ESP-IDF GPTimer and FreeRTOS task notification

Steps:
1. Build and flash the example.
2. Capture the marker output with a logic analyzer.
3. Compare intervals under normal load and during Wi-Fi activity in a separate extension.
4. Inspect notification counts greater than one as missed service opportunities.

source $IDF_PATH/export.sh
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor

The intended alarm period is 1 ms; the GPIO task marker ideally alternates at 500 Hz. Measure actual intervals and identify missed service events. This marker does not directly measure the hardware alarm edge.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Change MARKER_GPIO from 5 to 7 and move the analyzer probe. The GPTimer alarm is internal; the GPIO is only a task-service marker. Timing configuration must not change.
