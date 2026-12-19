#include "banco_placa.h"

#if PLACA_CONSOLA_USB_SERIAL_JTAG
#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"

void consola_iniciar(size_t tx_bytes, size_t rx_bytes) {
    usb_serial_jtag_driver_config_t u = USB_SERIAL_JTAG_DRIVER_CONFIG_DEFAULT();
    u.tx_buffer_size = tx_bytes;
    u.rx_buffer_size = rx_bytes;
    usb_serial_jtag_driver_install(&u);
    usb_serial_jtag_vfs_use_driver();
}

int consola_leer(uint8_t *c) { return usb_serial_jtag_read_bytes(c, 1, 0) == 1; }

#else
#include "driver/uart.h"
#include "driver/uart_vfs.h"

void consola_iniciar(size_t tx_bytes, size_t rx_bytes) {
    /* El búfer de recepción del driver tiene que ser mayor que la FIFO del UART (128 bytes). */
    if (rx_bytes < 256) rx_bytes = 256;
    uart_driver_install(PLACA_CONSOLA_UART, (int)rx_bytes, (int)tx_bytes, 0, NULL, 0);
    uart_set_baudrate(PLACA_CONSOLA_UART, PLACA_CONSOLA_BAUDIOS);
    uart_vfs_dev_use_driver(PLACA_CONSOLA_UART);
}

int consola_leer(uint8_t *c) { return uart_read_bytes(PLACA_CONSOLA_UART, c, 1, 0) == 1; }
#endif
