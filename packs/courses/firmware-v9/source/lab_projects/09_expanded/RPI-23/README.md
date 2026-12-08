# I2C temperature acquisition with TMP102

Decode a signed digital sensor measurement using a repeated-start transaction, with error handling and CSV output. TMP102 is chosen as a simpler register-level companion to BME688.

Hardware:
- TMP102 breakout: 3.3 V compatible, ADD0=GND for address 0x48; verify exact board
- I2C: BCM2 SDA pin 3, BCM3 SCL pin 5, common GND
- Pull-ups: Pi standard I2C pins already have pull-ups; account for breakout resistors

Steps:
1. Enable I2C and verify bus 1 exists.
2. Connect the sensor with power removed. Use a known address rather than scanning arbitrary industrial buses.
3. Confirm normal 12-bit temperature mode (extended mode disabled).
4. Run the logger and compare to an independent temperature reference.

python3 -m venv --system-site-packages .venv
source .venv/bin/activate
python -m pip install smbus2
python main.py

Compare ambient readings after thermal stabilization. Warm the sensor gently with a hand near the board and inspect response direction. Test the invalid-sample behavior by restarting with the sensor disconnected (power off before changing wiring).

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Change I2C_BUS from 1 to the verified software bus (e.g. 3) after configuring the overlay and moving SDA/SCL from GPIO2/3 to 23/24, physical 16/18, with external pull-ups. Keep TMP102 address 0x48 only if its strap agrees. Test repeated START and compare temperatures.
