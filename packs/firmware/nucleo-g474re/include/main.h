/* Lo que CubeMX pone en main.h: la HAL y los manejadores que usan los labs ST-2x. */
#ifndef MAIN_H
#define MAIN_H

#include "stm32g4xx_hal.h"

#ifdef __cplusplus
extern "C" {
#endif

extern UART_HandleTypeDef huart2;
extern TIM_HandleTypeDef htim3;
extern TIM_HandleTypeDef htim2;
extern ADC_HandleTypeDef hadc1;
extern I2C_HandleTypeDef hi2c1;
extern volatile uint32_t lab_b1_presses;

void Error_Handler(void);

#ifdef __cplusplus
}
#endif

#endif
