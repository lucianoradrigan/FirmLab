# ADC calibration and polling measurement

Perform a controlled STM32G4 single conversion with HAL1, including explicit calibration before normal conversion.

Hardware:
- Board: NUCLEO-G474RE; use a legal ADC1 channel available on the header
- Signal: Potentiometer powered from verified analog supply and GND, wiper to selected ADC pin
- CubeMX: ADC1 single-ended, 12-bit, software trigger, single conversion, appropriate sampling time

Steps:
1. Create board project and select ADC1 regular rank 1. Disable continuous conversion and DMA for this lab.
2. Set ADC clock and sampling time consistent with datasheet and source impedance.
3. Generate code, then call adc_demo after MX_ADC1_Init and before the main while loop.
4. Observe raw variable with debugger, or add a UART output in task context.



Measure VREF+ and input with a DMM. For nominal 12-bit conversion at 1.65 V and 3.3 V reference expect about 2048, subject to actual range and accuracy. Take measurements at several source impedances.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Baseline PA0/A0 ADC1 IN1; alternative PA1/A1 ADC1 IN2. Select the new rank in CubeMX, regenerate and move the wiper. Keep hadc1; the calibration and poll calls are identical.
