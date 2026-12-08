#include "main.h"
extern TIM_HandleTypeDef htim3;

void pwm_demo(void) {
    if(HAL_TIM_PWM_Start(&htim3,TIM_CHANNEL_1)!=HAL_OK)
        Error_Handler();
    const uint32_t arr=__HAL_TIM_GET_AUTORELOAD(&htim3);
    const uint32_t period=arr+1U;
    const uint32_t duties[]={25,50,75};
    for (;;) {
        for (unsigned i=0;i<3;i++) {
            uint32_t ccr=(period*duties[i])/100U;
            __HAL_TIM_SET_COMPARE(&htim3,TIM_CHANNEL_1,ccr);
            HAL_Delay(1000);
        }
    }
}
