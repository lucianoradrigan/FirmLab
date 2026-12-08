#include "main.h"
extern ADC_HandleTypeDef hadc1;
volatile uint32_t lab_adc_raw;
volatile uint32_t lab_adc_errors;

void adc_demo(void) {
    if(HAL_ADCEx_Calibration_Start(&hadc1,ADC_SINGLE_ENDED)!=HAL_OK)
        Error_Handler();
    for (;;) {
        if(HAL_ADC_Start(&hadc1)==HAL_OK) {
            if(HAL_ADC_PollForConversion(&hadc1,20)==HAL_OK)
                lab_adc_raw=HAL_ADC_GetValue(&hadc1);
            else lab_adc_errors++;
            if(HAL_ADC_Stop(&hadc1)!=HAL_OK) lab_adc_errors++;
        } else lab_adc_errors++;
        HAL_Delay(100);
    }
}
