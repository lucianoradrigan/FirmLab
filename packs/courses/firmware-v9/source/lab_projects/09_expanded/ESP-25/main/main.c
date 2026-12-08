#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include <string.h>
#include <stdint.h>
#include <stdbool.h>
#include "driver/uart.h"
#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define UART_TX 17  // alternative 15
#define UART_RX 18  // alternative 16
void app_main(void) {
    uart_config_t cfg={.baud_rate=115200,.data_bits=UART_DATA_8_BITS,
        .parity=UART_PARITY_DISABLE,.stop_bits=UART_STOP_BITS_1,
        .flow_ctrl=UART_HW_FLOWCTRL_DISABLE,.source_clk=UART_SCLK_DEFAULT};
    ESP_ERROR_CHECK(uart_param_config(UART_NUM_1,&cfg));
    ESP_ERROR_CHECK(uart_set_pin(UART_NUM_1,UART_TX,UART_RX,
                        UART_PIN_NO_CHANGE,UART_PIN_NO_CHANGE,
                        UART_PIN_NO_CHANGE,UART_PIN_NO_CHANGE));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_1,1024,0,0,NULL,0));
    char line[64]; size_t used=0; bool discard=false;
    for (;;) {
        uint8_t c;
        int n=uart_read_bytes(UART_NUM_1,&c,1,pdMS_TO_TICKS(100));
        if(n!=1) continue;
        if(c=='\n') {
            if(discard) uart_write_bytes(UART_NUM_1,"ERR overflow\n",13);
            else {
                uart_write_bytes(UART_NUM_1,"RX ",3);
                uart_write_bytes(UART_NUM_1,line,used);
                uart_write_bytes(UART_NUM_1,"\n",1);
            }
            used=0; discard=false;
        } else if(c!='\r' && !discard) {
            if(used<sizeof(line)-1) line[used++]=c;
            else discard=true;
        }
    }
}
