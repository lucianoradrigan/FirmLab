#include "main.h"
#include <stdint.h>
extern ADC_HandleTypeDef hadc1;
extern TIM_HandleTypeDef htim2;
#define HALF 64U
static uint16_t buf[2*HALF];
static volatile uint32_t produced[2];
volatile uint32_t lab_dma_mean;
volatile uint32_t lab_dma_overruns;
void HAL_ADC_ConvHalfCpltCallback(ADC_HandleTypeDef *h) {
    if(h==&hadc1) produced[0]++;
}
void HAL_ADC_ConvCpltCallback(ADC_HandleTypeDef *h) {
    if(h==&hadc1) produced[1]++;
}
void dma_demo(void) {
    uint32_t consumed[2]={0,0};
    if(HAL_ADCEx_Calibration_Start(&hadc1,ADC_SINGLE_ENDED)!=HAL_OK)
        Error_Handler();
    if(HAL_ADC_Start_DMA(&hadc1,(uint32_t *)buf,2*HALF)!=HAL_OK)
        Error_Handler();
    if(HAL_TIM_Base_Start(&htim2)!=HAL_OK) Error_Handler();
    for (;;) {
        for(unsigned k=0;k<2;k++) {
            uint32_t gen=produced[k];
            if(gen==consumed[k]) continue;
            if(gen-consumed[k]>1) lab_dma_overruns+=gen-consumed[k]-1;
            uint32_t other=produced[1-k];
            uint32_t sum=0;
            for(unsigned i=0;i<HALF;i++) sum+=buf[k*HALF+i];
            // A subsequent half completion signals reuse of this half.
            if(produced[1-k]==other && produced[k]==gen)
                lab_dma_mean=sum/HALF;
            else lab_dma_overruns++;
            consumed[k]=gen;
        }
    }
}
