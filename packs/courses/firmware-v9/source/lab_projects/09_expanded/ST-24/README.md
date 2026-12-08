# DAC waveform from a lookup table

Generate an analog waveform with a timer-triggered DAC and circular DMA; compare with PWM-filtered analog generation.

Hardware:
- DAC: DAC1 channel 1 external output; choose mapped header pin and verify output buffer setting
- Timer: TIM6 TRGO update; 16 kHz target from actual clock tree
- DMA: DAC request, memory-to-peripheral, circular, halfword alignment; configure underrun handling
- Load: High impedance scope input only; no speaker or low impedance load

Steps:
1. In CubeMX enable DAC1 CH1, external output, timer trigger TIM6 TRGO. Select the matching DAC request and DMA.
2. Configure TIM6 master update trigger at 16 kHz. Check clock tree and enable relevant IRQs.
3. Generate code, add dac_demo, and call after MX DAC, DMA and TIM6 initialization.
4. Measure the waveform before attaching any other load.



At 16 kHz trigger rate and 16 codes, expect 1 kHz waveform. Ideal midpoint is about VREF/2 and peak amplitude 1000*VREF/4096. Measure actual offset, amplitude and staircase transitions.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
DAC1 CH1 external output PA4/A2 is the baseline. To test CH2 PA5/D13, enable channel 2 in CubeMX, select its DMA request, replace every DAC_CHANNEL_1 call with DAC_CHANNEL_2, and move the scope. PA5 has LED loading; use PA4 for reference accuracy. Confirm buffer and trigger settings.
