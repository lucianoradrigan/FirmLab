# UART framed messages with bounded receive

Build an MCU-to-gateway serial exchange with explicit newline framing, overflow recovery and no indefinite blocking.

Hardware:
- UART1: GPIO17 TX and GPIO18 RX; verify board availability
- Adapter: 3.3 V USB-UART; cross TX/RX, connect common GND; do not connect 5 V power
- Configuration: 115200 baud, 8N1, no hardware flow control

Steps:
1. Keep USB debug console separate from UART1 data.
2. Build the project and attach a 3.3 V serial adapter.
3. Send lines of text from a serial terminal configured for LF or CRLF.
4. Send more than 63 bytes and then a short valid line to verify resynchronization.

source $IDF_PATH/export.sh
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor

Use a terminal to send hello followed by LF; expect RX hello. An oversized line returns ERR overflow; a subsequent valid line works. Check bit period near 8.68 microseconds.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Change UART_TX 17 to 15 and UART_RX 18 to 16. Cross wires with the external adapter and retain common GND, 115200 8N1 and UART1. Do not use native USB pins 19/20 or the console UART0 pair.
