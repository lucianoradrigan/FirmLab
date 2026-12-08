# Timer clock calculation and PWM verification

Generate a hardware PWM on NUCLEO-G474RE and verify frequency and duty with an oscilloscope. HAL1 API.

Hardware:
- Timer: TIM3 CH1 PWM output; choose legal AF pin on board and record it
- Clock: Configure and inspect TIM3 kernel clock in CubeMX; example 170 MHz, PSC=169, ARR=999
- Output: Scope probe to selected PWM pin and common GND; LED optional via 470 ohm

Steps:
1. Create NUCLEO-G474RE project in standalone CubeMX; select STM32CubeG4 HAL1 package.
2. In Pinout select TIM3 PWM Generation CH1, up-counting, enable auto-reload preload, PWM mode 1, pulse 250, active high.
3. Use Clock Configuration and recompute PSC and ARR from the actual timer clock.
4. Generate code, open the resulting project in CubeIDE, and insert the listing into USER CODE or add a module. Call pwm_demo after MX_TIM3_Init.
5. Build, connect ST-LINK and debug. Change duty values only within the configured period.



At 170 MHz timer clock with PSC=169 and ARR=999, expect 1 kHz. Measure 25, 50 and 75 percent duty. If the kernel clock differs, recalculate. Record actual pin and AF selection in the lab report.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Baseline TIM3 CH1 PA6 (D12), AF2; alternative PB4 (D5), AF2. Select in CubeMX, regenerate and move the scope. The htim3 and TIM_CHANNEL_1 calls remain identical. Disable conflicting SPI1 MISO / JTAG; SWD remains on PA13/14.
