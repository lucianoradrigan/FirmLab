# GPIO interrupt to a bounded FreeRTOS queue

Use a short ISR and a task that handles debouncing and output. Quantify queue loss rather than doing work inside the interrupt.

Hardware:
- Board: ESP32-S3 DevKit; verify GPIO4 and GPIO5 are exposed and free
- Button: GPIO4 to GND; internal pull-up enabled, optional external pull-up
- LED: GPIO5 via 470 ohm resistor to LED to GND

Steps:
1. Build and flash using ESP-IDF 6.1 branch.
2. Connect the button and LED with power removed.
3. Press the button slowly, then rapidly; observe queue consumer output.
4. Use a logic analyzer to see physical switch bounce.

source $IDF_PATH/export.sh
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor

Compare LED changes to intentional presses. Measure bounce duration. To quantify queue drops, add an ISR-safe counter with a defined synchronization strategy; the current listing does not count drops.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Change BUTTON_GPIO from 4 to 6 and LED_GPIO from 5 to 7; move both wires. The code uses these names for masks, ISR and output. Confirm active-low button events and LED response; use independent labs, not conflicting merged assignments.
