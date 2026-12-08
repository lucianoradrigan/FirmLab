# Absolute-deadline sampling and GPIO timing

Use GPIO Zero on the Pi as a Linux acquisition scheduler, not as a hard real-time timer. Quantify missed periods and export timestamp evidence.

Hardware:
- LED: BCM17 (physical pin 11) through 470 ohm resistor to LED and GND
- Reference: Logic analyzer on BCM17 and GND; 3.3 V compatible
- Software: Raspberry Pi OS, python3-gpiozero, python3-lgpio

Steps:
1. Install the system packages; use BCM numbering in code. Verify pinout on the exact board.
2. With power removed wire LED and analyzer. Boot and run the program without background load.
3. Run it again during CPU and disk activity. Use the same sampling configuration.
4. Compare CSV period errors with physical GPIO transition intervals.

sudo apt install python3-gpiozero python3-lgpio
python3 main.py

Check that the LED toggles roughly every 10 ms, yielding a 50 Hz square wave if no periods are skipped. Calculate maximum lateness and number of skipped periods from timing.csv. No specific Linux latency is guaranteed.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Edit MARKER_GPIO from 17 to 22; move the LED/resistor and analyzer from pin 11 to 15. Keep GND and timing unchanged. Check pinctrl and compare timestamp and physical edge results.
