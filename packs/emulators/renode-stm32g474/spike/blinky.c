/* Spike Etapa 1: parpadeo de LD2 (PA5) y mensajes por USART2 en un STM32G474, sin HAL.
 * Registros según RM0440. Reloj: HSI16 (16 MHz) tras el reset. */
#include <stdint.h>

#define REG(addr) (*(volatile uint32_t *)(addr))
#define RCC_AHB2ENR   REG(0x4002104C)
#define RCC_APB1ENR1  REG(0x40021058)
#define GPIOA_MODER   REG(0x48000000)
#define GPIOA_AFRL    REG(0x48000020)
#define GPIOA_BSRR    REG(0x48000018)
#define USART2_CR1    REG(0x40004400)
#define USART2_BRR    REG(0x4000440C)
#define USART2_ISR    REG(0x4000441C)
#define USART2_TDR    REG(0x40004428)

static void uart_putc(char c) {
  while (!(USART2_ISR & (1u << 7))) {} /* TXE */
  USART2_TDR = (uint32_t)c;
}
static void uart_puts(const char *s) { while (*s) uart_putc(*s++); }
static void uart_putu(uint32_t v) {
  char buf[11]; int i = 10; buf[i] = 0;
  do { buf[--i] = (char)('0' + v % 10); v /= 10; } while (v);
  uart_puts(&buf[i]);
}
static void delay(volatile uint32_t n) { while (n--) {} }

int main(void) {
  RCC_AHB2ENR |= 1u << 0;   /* GPIOAEN */
  RCC_APB1ENR1 |= 1u << 17; /* USART2EN */
  /* PA5 salida; PA2 función alternativa AF7 (USART2_TX). */
  GPIOA_MODER = (GPIOA_MODER & ~((3u << 10) | (3u << 4))) | (1u << 10) | (2u << 4);
  GPIOA_AFRL = (GPIOA_AFRL & ~(0xFu << 8)) | (7u << 8);
  USART2_BRR = 16000000u / 115200u;
  USART2_CR1 = (1u << 3) | (1u << 0); /* TE | UE */

  uart_puts("G474 spike: hello from USART2\r\n");
  for (uint32_t n = 0;; n++) {
    GPIOA_BSRR = (n & 1) ? (1u << (5 + 16)) : (1u << 5); /* reset / set PA5 */
    uart_puts("tick "); uart_putu(n); uart_puts((n & 1) ? " LD2=off\r\n" : " LD2=on\r\n");
    delay(200000);
  }
}

/* Tabla de vectores mínima y arranque. */
extern uint32_t _estack, _sidata, _sdata, _edata, _sbss, _ebss;
void Reset_Handler(void) {
  uint32_t *src = &_sidata, *dst = &_sdata;
  while (dst < &_edata) *dst++ = *src++;
  for (dst = &_sbss; dst < &_ebss;) *dst++ = 0;
  main();
  for (;;) {}
}
void Default_Handler(void) { for (;;) {} }
__attribute__((section(".isr_vector"), used))
const void *vectors[16] = { &_estack, Reset_Handler, Default_Handler, Default_Handler };
