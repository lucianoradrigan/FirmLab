# Timer-triggered ADC with circular DMA and block ownership

Acquire a deterministic sample stream using timer TRGO and DMA, then compute block means outside the ISR.

Hardware:
- ADC1: 12-bit, external trigger TIM2 TRGO rising edge, continuous DMA requests; one regular channel
- TIM2: Internal clock; TRGO update event; choose PSC/ARR for 1 kHz
- DMA: Circular, peripheral-to-memory, halfword data alignment, memory increment, half/full IRQ
- Input: Low-voltage source in ADC range; verify with oscilloscope

Steps:
1. In CubeMX configure TIM2 master output trigger as Update, ADC regular trigger as TIM2 TRGO rising edge, and ADC1 DMA circular. Confirm the selected trigger exists on G474.
2. Enable DMA interrupt and verify generated DMA IRQ handler calls HAL_DMA_IRQHandler.
3. Generate code. Add the listing to USER CODE; call dma_demo after all relevant MX init calls.
4. Use debugger to inspect means and overrun count; avoid breaking during DMA acquisition when measuring timing.



At 1 kHz, 64 samples occupy 64 ms. Compare measured callback intervals to this budget. Inspect overrun counts; intentionally delay the worker and observe errors. Use a timer output or external trigger marker to check actual sample timing.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Use PA0/A0 ADC1 IN1 or PA1/A1 ADC1 IN2. Reconfigure rank 1, not DMA channel by hand. Keep TIM2 TRGO and ADC1 circular DMA; check sampling block timing and overrun count after moving the wiper.
