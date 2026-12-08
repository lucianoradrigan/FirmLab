#include "main.h"
#include <stdint.h>
extern UART_HandleTypeDef huart2;
static uint8_t rx;
static uint8_t ring[128];
static volatile uint32_t head,tail;
volatile uint32_t lab_uart_dropped,lab_uart_errors;
void HAL_UART_RxCpltCallback(UART_HandleTypeDef *h) {
    if(h!=&huart2) return;
    uint32_t next=(head+1U)&127U;
    if(next==tail) lab_uart_dropped++;
    else { ring[head]=rx; __DMB(); head=next; }
    if(HAL_UART_Receive_IT(h,&rx,1)!=HAL_OK) lab_uart_errors++;
}
void uart_demo(void) {
    if(HAL_UART_Receive_IT(&huart2,&rx,1)!=HAL_OK) Error_Handler();
    for (;;) {
        if(tail!=head) {
            __DMB(); uint8_t c=ring[tail];
            tail=(tail+1U)&127U;
            if(HAL_UART_Transmit(&huart2,&c,1,20)!=HAL_OK)
                lab_uart_errors++;
        }
    }
}
