# Lo común a todo firmware del banco: la consola (USB-Serial/JTAG o UART, según el perfil de la
# placa) y las consultas sobre sus pines. placa_gen.h lo genera herramientas/compilar.py.
idf_component_register(SRCS "consola.c" "placa.c"
                       INCLUDE_DIRS "." "${BANCO_PLACA_DIR}"
                       REQUIRES esp_driver_uart esp_driver_usb_serial_jtag esp_driver_gpio vfs)
