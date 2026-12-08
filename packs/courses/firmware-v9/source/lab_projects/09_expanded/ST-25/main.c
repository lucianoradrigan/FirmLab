#include "main.h"
#include <stdint.h>
extern I2C_HandleTypeDef hi2c1;
volatile uint8_t lab_bme_id;
volatile uint32_t lab_bme_errors;
void bme_id_demo(void) {
    const uint16_t address=(0x76U<<1);
    for (;;) {
        uint8_t id=0;
        HAL_StatusTypeDef e=HAL_I2C_Mem_Read(&hi2c1,address,0xD0,
                              I2C_MEMADD_SIZE_8BIT,&id,1,100);
        if(e==HAL_OK) lab_bme_id=id;
        else lab_bme_errors++;
        HAL_Delay(500);
    }
}
