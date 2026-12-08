# I2C register transaction and sensor identification

Read the BME688 chip identity using STM32 HAL1, and isolate electrical faults before implementing the full Bosch compensation driver.

Hardware:
- I2C1: Select legal SCL/SDA AF pins in CubeMX, open-drain, 100 kHz
- BME688: 3.3 V-compatible breakout, CSB high for I2C, SDO chooses 0x76 or 0x77
- Pull-ups: Check board pull-ups, rise time and sink current; common ground

Steps:
1. Create project and set I2C1 timing in CubeMX based on the actual peripheral clock.
2. Set sensor address by wiring SDO with power off. Use exact breakout guide for power levels.
3. Generate and call bme_id_demo after MX_I2C1_Init.
4. Inspect the ID and error variables in debugger; use a logic analyzer to decode address and register read.



Expected BME68x chip ID is 0x61. Confirm exact variant by additional identification and board documentation; 0x61 alone does not distinguish every BME68x device. Observe ACK and repeated start. No gas or humidity measurement is claimed.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
I2C1 baseline PB8 SCL and PB9 SDA, both AF4; alternative PB8 SCL and PB7 SDA AF4. Verify morpho position in UM2505, move SDA and its pull-up and regenerate. Keep hi2c1 and address; confirm ID 0x61. For FDCAN coexistence use PA11/PA12 for FDCAN1 if free.
