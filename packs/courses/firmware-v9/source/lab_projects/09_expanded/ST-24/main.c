#include "main.h"
#include <stdint.h>
extern DAC_HandleTypeDef hdac1;
extern TIM_HandleTypeDef htim6;
static uint16_t samples[16]={
  2048,2431,2755,2972,3048,2972,2755,2431,
  2048,1665,1341,1124,1048,1124,1341,1665
};
void dac_demo(void) {
    if(HAL_DAC_Start_DMA(&hdac1,DAC_CHANNEL_1,
       (uint32_t *)samples,16,DAC_ALIGN_12B_R)!=HAL_OK)
        Error_Handler();
    if(HAL_TIM_Base_Start(&htim6)!=HAL_OK) Error_Handler();
    for (;;) HAL_Delay(1000);
}
