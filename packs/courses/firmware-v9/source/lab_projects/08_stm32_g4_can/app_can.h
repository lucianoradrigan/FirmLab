#ifndef APP_CAN_H
#define APP_CAN_H
#include "stm32g4xx_hal.h"
HAL_StatusTypeDef app_can_start(void);
HAL_StatusTypeDef app_can_send(uint16_t code);
#endif
