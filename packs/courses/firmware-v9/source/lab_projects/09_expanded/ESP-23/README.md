# SPI external ADC and chip-select transactions

Demonstrate the ESP-IDF SPI master driver with a MCP3008, matching the Raspberry Pi ADC lab.

Hardware:
- MCP3008: VDD, VREF=3.3 V; both grounds to GND; decouple locally
- SPI2: GPIO12 SCLK, GPIO11 MOSI, GPIO13 MISO, GPIO10 CS; verify all are free
- Analog source: CH0 potentiometer, bounded by VREF

Steps:
1. Wire the ADC using package pin numbers from its data sheet.
2. Set SPI mode 0 and initially use 500 kHz.
3. Build and run; compare the result with the Pi implementation.
4. Use a logic analyzer with CS trigger and inspect the three transferred bytes.

source $IDF_PATH/export.sh
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor

At half VREF expect approximately 512. Check the MOSI sequence 01 80 00 for channel zero. Compare the response bits against the Python lab on the same ADC and input.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Change SPI_CS from 10 to 7 and move CS only; MOSI11, MISO13, SCLK12 remain. Optionally move the data and clock as a group to MOSI15, MISO16, SCLK17 (only if free); edit named definitions and keep initial clock 500 kHz. Verify mode 0 and CS framing.
