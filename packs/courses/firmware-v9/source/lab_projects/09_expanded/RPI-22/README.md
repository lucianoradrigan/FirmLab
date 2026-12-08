# External SPI ADC with MCP3008

Measure voltage with a documented external ADC because the Raspberry Pi GPIO header has no analog inputs.

Hardware:
- MCP3008: VDD and VREF to 3.3 V; AGND and DGND to GND; add local decoupling
- SPI0: BCM11 SCLK pin 23; BCM10 MOSI pin 19; BCM9 MISO pin 21; BCM8 CE0 pin 24
- Input: CH0 potentiometer wiper between GND and VREF; verify voltage independently

Steps:
1. Enable SPI in raspi-config, reboot if requested, and check /dev/spidev0.0.
2. Use the actual MCP3008 package pinout. Avoid 5 V on Raspberry Pi logic pins.
3. Wire the ADC with power off, then measure VREF and CH0.
4. Run the program and compare measured voltage against a DMM at five positions.

sudo apt install python3-spidev
ls -l /dev/spidev*
python3 main.py

Record a table of DMM voltage, mean code, converted voltage and residual. At approximately half VREF expect a code near 512, allowing device and source errors. Check clock, CS and MOSI/MISO on a logic analyzer.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Change SPI_DEVICE from 0 to 1 and move only CS from physical 24 to 26; verify spidev0.1 exists. Change ADC_CHANNEL from 0 to 1 and move wiper to MCP3008 CH1 for a separate exercise. These are independent changes; data/clock wiring stays fixed.
