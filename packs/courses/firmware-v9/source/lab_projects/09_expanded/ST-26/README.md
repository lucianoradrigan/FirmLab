# Interrupt-driven UART receive with a bounded ring buffer

Separate a HAL1 interrupt callback from byte parsing, demonstrating explicit ownership and loss accounting.

Hardware:
- USART: Use USART2 or another configured port routed to an accessible connector; verify board ST-LINK VCP routing
- Settings: 115200 baud, 8N1, NVIC USART interrupt enabled
- Connection: 3.3 V serial adapter or documented ST-LINK VCP; common GND

Steps:
1. Create project and enable selected USART async mode and interrupt. Verify handle name; adapt huart2 if another port is selected.
2. Ensure IRQ handler calls HAL_UART_IRQHandler. Add callback and demo in USER CODE.
3. Call uart_demo after MX_USART2_UART_Init.
4. Send short and long lines; monitor dropped and receive-error counters.



Send a known byte sequence and compare echoed bytes. At sustained baud rate the blocking echo may fall behind; inspect dropped count. This intentionally exposes the limit of per-byte interrupts.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Use USART2 PA2/PA3 AF7 only with confirmed VCP electrical routing; for external 3.3 V adapter use PB3/PB4 AF7 with SWO/full JTAG disabled, and check SPI/PWM conflicts. Keep huart2 and callback. If choosing LPUART1 instead, regenerate and change the handle and callback filter everywhere, including IRQ selection.
