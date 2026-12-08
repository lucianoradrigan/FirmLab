# ESP-IDF 6.1.1 I2C to classical CAN
External BME688 module (3.3 V, SDA GPIO8, SCL GPIO9, pull-ups, address 0x76) and 3.3-V-compatible CAN transceiver (TX GPIO4, RX GPIO5), two 120-ohm end terminations and another active node. This reads the chip ID and transmits validity, not physical environmental measurements. `idf.py set-target esp32s3; idf.py build; idf.py -p PORT flash monitor`. Source reviewed, not cross-compiled or tested on a board.

Remap example: SDA_GPIO=16, SCL_GPIO=17, CAN_TX=15, CAN_RX=18; move wires and verify free pins, rebuild, check ID and frame.
