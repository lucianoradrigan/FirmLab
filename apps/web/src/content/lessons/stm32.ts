import type { LessonEntry } from "@/domain/lesson";
import { LINE_LESSONS } from "./line-labs";
import { GUIDED } from "@/content/guided";

// The STM32 track, on the NUCLEO-G474RE: labs ST-21…26 of the course's firmware handbook
// (packs/courses/firmware-v9/source/expanded/05.tex, code in lab_projects/09_expanded/ST-2x).
// The previews run the same logic as the handbook's C code (src/labs/stm32/*-firmware.ts).
// Pins follow UM2505 Rev 7, table 15 (the board pack, packs/boards/nucleo-g474re).

const CUBE = "STM32CubeIDE ▸ Project ▸ Build · Run ▸ Debug (ST-LINK)";

export const stm32Lessons: readonly LessonEntry[] = [
  {
    kind: "lesson",
    id: "ST-21",
    track: "stm32",
    title: "Timer PWM",
    status: "simulated, not yet run on a board",
    heading: "Timer clock calculation and PWM verification",
    goal: "Generate a hardware PWM with TIM3 channel 1, predict its frequency from the timer clock, PSC and ARR, and check frequency and duty on the oscilloscope.",
    goalLine: "f = f_TIM / ((PSC + 1) · (ARR + 1))",
    learn: ["timer kernel clock", "prescaler and auto-reload", "PWM mode 1", "alternate functions"],
    usb: true,
    pins: [
      { pin: "PA6", role: "PWM", side: "R" },
      { pin: "GND", idx: 3, role: "probe −", side: "R", kind: "gnd" },
    ],
    cmd: CUBE,
    wiring: {
      rows: [
        ["D12 (PA6), AF2", "scope probe tip", "TIM3_CH1 output"],
        ["GND (CN5)", "scope ground clip", "common ground"],
        ["D12 (PA6)", "470 Ω → LED (+), LED (−) → GND", "optional, to see the duty change"],
      ],
    },
    guided: GUIDED["ST-21"],
    steps: [
      "In CubeMX create a NUCLEO-G474RE project with the STM32CubeG4 HAL1 package.",
      "Pinout: TIM3 ▸ PWM Generation CH1, up-counting, auto-reload preload on, PWM mode 1, pulse 250, active high. Check that PA6 shows <code>TIM3_CH1</code> (AF2).",
      "Clock Configuration: read the real TIM3 kernel clock and recompute PSC and ARR from it (example: 170 MHz, PSC = 169, ARR = 999 → 1 kHz).",
      "Generate code, add <code>pwm_demo()</code> after <code>MX_TIM3_Init()</code>, then build and debug over ST-LINK.",
      "Measure on the scope: 1 kHz, and a duty that steps 25 → 50 → 75 % once per second.",
    ],
    note: "No PWM? Check the pin's alternate function, the channel and the output enable. Wrong frequency? Recheck the prescaler convention (the timer divides by PSC + 1) and the APB timer clock. Never drive a motor or a MOSFET gate straight from the pin.",
    preview: { widget: "st-pwm" },
    panels: [],
    variants: [
      { key: "pa6", label: "PA6 · D12", short: "D12", previewMode: "PA6" },
      {
        key: "pb4",
        label: "PB4 · D5",
        short: "D5",
        previewMode: "PB4",
        pins: [
          { pin: "PB4", role: "PWM", side: "R" },
          { pin: "GND", idx: 3, role: "probe −", side: "R", kind: "gnd" },
        ],
        wiring: {
          rows: [
            ["D5 (PB4), AF2", "scope probe tip", "TIM3_CH1, alternative route"],
            ["GND (CN5)", "scope ground clip", "common ground"],
            ["D5 (PB4)", "470 Ω → LED (+), LED (−) → GND", "optional"],
          ],
        },
        note: "PB4 is also SPI1 MISO and the JTAG NJTRST pin: free them in CubeMX before routing TIM3_CH1 here. The code does not change: <code>htim3</code> and <code>TIM_CHANNEL_1</code> stay the same, only the generated GPIO setup moves.",
      },
    ],
  },
  {
    kind: "lesson",
    id: "ST-22",
    track: "stm32",
    title: "ADC polling",
    status: "emulated (Renode) · not yet run on a board",
    heading: "ADC calibration and a polled conversion",
    goal: "Calibrate ADC1, then convert A0 (PA0, ADC1_IN1) once every 100 ms by software trigger and polling, and read the raw 12-bit result.",
    goalLine: "raw = V_in / V_REF+ · 4095",
    learn: ["ADC calibration", "software-triggered conversion", "polling with a timeout", "12-bit results"],
    usb: true,
    pins: [
      { pin: "PA0", role: "wiper", side: "L" },
      { pin: "3V3", idx: 3, role: "pot +", side: "L", kind: "power" },
      { pin: "GND", idx: 5, role: "pot −", side: "L", kind: "gnd" },
    ],
    cmd: CUBE,
    wiring: {
      rows: [
        ["potentiometer, one end", "3V3 (CN6)", "the analog supply"],
        ["potentiometer, wiper", "A0 (PA0), ADC1_IN1", "the voltage you read"],
        ["potentiometer, other end", "GND (CN6)", "common ground"],
      ],
    },
    guided: GUIDED["ST-22"],
    steps: [
      "In CubeMX: ADC1 ▸ IN1 single-ended, 12-bit, software trigger, single conversion, no DMA; a sampling time that suits the source impedance.",
      "Generate code and call <code>adc_demo()</code> after <code>MX_ADC1_Init()</code>.",
      "In the emulator: compile and run, then move the A0 slider. The monitor shows <code>lab_adc_raw</code> every time it changes, as a debugger watch would.",
      "Put the slider at 1.65 V: the raw value is about 2048 with a 3.3 V reference.",
    ],
    note: "Calibrate with the ADC disabled, before the first conversion. Never put more than 3.3 V on PA0: the analog inputs are not 5 V tolerant.",
    preview: { widget: "st-emulated" },
    panels: [],
  },
  {
    kind: "lesson",
    id: "ST-23",
    track: "stm32",
    title: "ADC with DMA",
    status: "not emulated yet (needs DMA) · not yet run on a board",
    heading: "Timer-triggered ADC with circular DMA",
    goal: "Sample A0 at 1 kHz with TIM2 TRGO as the ADC trigger, move every sample with circular DMA, and compute block means outside the interrupt.",
    learn: ["timer-triggered conversions", "circular DMA", "half and full transfer callbacks", "buffer ownership"],
    usb: true,
    pins: [
      { pin: "PA0", role: "input", side: "L" },
      { pin: "GND", idx: 5, role: "GND", side: "L", kind: "gnd" },
    ],
    cmd: CUBE,
    wiring: {
      rows: [
        ["low-voltage source (0–3.3 V)", "A0 (PA0), ADC1_IN1", "the sampled signal"],
        ["source ground", "GND (CN6)", "common ground"],
      ],
    },
    steps: [
      "TIM2: internal clock, PSC and ARR for 1 kHz, master output trigger = Update.",
      "ADC1: external trigger TIM2 TRGO rising edge, DMA continuous requests, one regular channel; DMA circular, peripheral to memory, half-word, with its interrupt.",
      "Generate code, add the listing and call <code>dma_demo()</code> after every MX init.",
      "Watch <code>lab_dma_mean</code> and <code>lab_dma_overruns</code>; then slow the worker down on purpose and see the overruns climb.",
    ],
    note: "Not in the emulator yet: the platform's DMA model does not move the ADC's samples on this chip (see docs/emulacion.md). Run it on a board, or read the code and the timing budget: 64 samples at 1 kHz fill a half-buffer every 64 ms.",
    panels: [],
  },
  {
    kind: "lesson",
    id: "ST-24",
    track: "stm32",
    title: "DAC waveform",
    status: "not emulated yet (needs the DAC) · not yet run on a board",
    heading: "A DAC waveform from a table, paced by TIM6 and DMA",
    goal: "Play a 16-sample table on DAC1 channel 1 (PA4) with DMA, one sample per TIM6 update, and measure the waveform on the scope.",
    goalLine: "f_out = f_TIM6 / 16",
    learn: ["DAC output", "timer-paced DMA", "sample tables", "output buffer"],
    usb: true,
    pins: [
      { pin: "PA4", role: "DAC out", side: "L" },
      { pin: "GND", idx: 5, role: "probe −", side: "L", kind: "gnd" },
    ],
    cmd: CUBE,
    wiring: {
      rows: [
        ["A2 (PA4), DAC1_OUT1", "scope probe tip", "the waveform"],
        ["GND (CN6)", "scope ground clip", "common ground"],
      ],
    },
    steps: [
      "DAC1 ▸ OUT1 with its output buffer, trigger TIM6 TRGO; DMA circular, memory to peripheral, word.",
      "TIM6: PSC and ARR for the sample rate you want; master output trigger = Update.",
      "Generate code and call <code>dac_demo()</code> after the MX inits.",
      "On the scope: a 16-step waveform; change ARR and watch its frequency follow.",
    ],
    note: "Not in the emulator yet: the platform has no DAC model for this chip (see docs/emulacion.md). The DAC output is not a power output: drive a load through a buffer.",
    panels: [],
  },
  {
    kind: "lesson",
    id: "ST-25",
    track: "stm32",
    title: "I2C sensor ID",
    status: "emulated (Renode, the course's BME688) · not yet run on a board",
    heading: "An I2C register read: the sensor's chip ID",
    goal: "Read register 0xD0 of a Bosch BME68x/BME280 at address 0x76 on I2C1 (PB8 SCL, PB9 SDA) every 500 ms, and count the errors.",
    learn: ["I2C addressing", "register reads (HAL_I2C_Mem_Read)", "ACK and repeated start", "pull-ups"],
    usb: true,
    pins: [
      { pin: "PB8", role: "SCL", side: "R" },
      { pin: "PB9", role: "SDA", side: "R" },
      { pin: "3V3", idx: 3, role: "3.3 V", side: "L", kind: "power" },
      { pin: "GND", idx: 3, role: "GND", side: "R", kind: "gnd" },
    ],
    cmd: CUBE,
    wiring: {
      rows: [
        ["D15 (PB8), AF4", "sensor SCL", "open drain, with a pull-up"],
        ["D14 (PB9), AF4", "sensor SDA", "open drain, with a pull-up"],
        ["3V3 / GND", "sensor VCC / GND", "SDO to GND for address 0x76; CSB high for I2C"],
      ],
    },
    guided: GUIDED["ST-25"],
    steps: [
      "In CubeMX: I2C1 at 100 kHz with the timing for the real peripheral clock; check that PB8/PB9 take AF4.",
      "Generate code and call <code>bme_id_demo()</code> after <code>MX_I2C1_Init()</code>.",
      "In the emulator: compile and run; the monitor shows <code>lab_bme_id</code>. The virtual sensor is the course's BME688 (the same model as on the ESP32 and in the browser), so it answers 0x61.",
      "On the board, a BME688 answers 0x61: compare, and read the errors counter when the sensor is unplugged.",
    ],
    note: "No answer (NACK)? Check the address (SDO), the pull-ups and the common ground before the code. 0x60 is a BME280, 0x61 a BME68x: the ID alone does not tell every variant apart.",
    preview: { widget: "st-emulated" },
    panels: [],
  },
  {
    kind: "lesson",
    id: "ST-26",
    track: "stm32",
    title: "UART ring buffer",
    status: "simulated, not yet run on a board",
    heading: "Interrupt-driven UART receive with a bounded ring buffer",
    goal: "Receive bytes in an interrupt callback, hand them to the main loop through a 128-slot ring buffer, and count the bytes you lose when the consumer falls behind.",
    learn: ["UART interrupts", "single-producer ring buffer", "memory barriers", "overflow accounting"],
    usb: true,
    pins: [],
    cmd: CUBE,
    wiring: {
      rows: [
        ["ST-LINK USB", "your computer", "virtual COM port, 115200 8N1"],
        ["PA2 / PA3 (USART2 here; UM2505 names LPUART1)", "ST-LINK VCP (default solder bridges SB17, SB23)", "no wires to add"],
      ],
    },
    guided: GUIDED["ST-26"],
    steps: [
      "Enable the UART that reaches the ST-LINK virtual COM port in asynchronous mode at 115200 8N1, with its NVIC interrupt on.",
      "Check that the IRQ handler calls <code>HAL_UART_IRQHandler</code>; add the callback and <code>uart_demo()</code> in USER CODE, after the UART init.",
      "Open a serial terminal at 115200 and type: every byte comes back (echo).",
      "Paste a long line and watch <code>lab_uart_dropped</code> and <code>lab_uart_errors</code> in the debugger.",
    ],
    note: "On the NUCLEO-G474RE the ST-LINK virtual COM port is wired to <b>PA2/PA3</b> (UM2505 §7.6.5, table 11, default solder bridges SB17 and SB23). UM2505 names LPUART1, but PA2/PA3 also carry USART2_TX/RX (DS12288, table 12), so this lab's USART2 on PA2/PA3 reaches the same port; <code>hlpuart1</code> works too. D0/D1 on the Arduino header are USART1 (PC5/PC4), not the VCP. If reception stops after an overrun, handle the HAL error flags in task context.",
    preview: { widget: "st-uart" },
    panels: [],
  },
  // Línea T, T6.
  ...LINE_LESSONS.filter((l) => l.track === "stm32"),
];
