import type { GuidedStep } from "@/domain/guided";

// The first lab of each board, step by step (Etapa 13.5). Every fact comes from the lab's own
// code or from its lesson (which cites its sources): UNO-01 from
// packs/firmware/arduino-uno-r3/labs/UNO-01/src/main.cpp; ESP32 "01" from
// upstream/esp-labs/labs/01-hello/src/main.cpp; ST-21 from the firmware handbook's
// lab_projects/09_expanded/ST-21/main.c (pins: UM2505, in the board pack); RPI-21 from
// lab_projects/09_expanded/RPI-21/main.py. Spanish: src/locales/es/content/lessons/*.json.

export const UNO_01: readonly GuidedStep[] = [
  {
    id: "read",
    goal: "Know what the program does before you run it.",
    do: "Open the lab's code (the editor in <b>Preview</b>) and find <code>setup()</code> and <code>loop()</code>.",
    expect: "<code>setup()</code> makes D13 an output and opens the serial port at 115200 baud; <code>loop()</code> turns the LED on, waits, turns it off and waits.",
    check: { kind: "manual" },
    hints: [
      "<code>setup()</code> runs once at power-up; <code>loop()</code> runs again and again.",
      "Look for <code>pinMode</code>, <code>Serial.begin</code> and the two <code>digitalWrite</code> calls.",
    ],
    why: "The Arduino core calls <code>setup()</code> once and then <code>loop()</code> forever: every Arduino program has this shape.",
    link: { to: "/boards/arduino-uno-r3", label: "The Uno's pinout: D13 is PB5" },
  },
  {
    id: "run",
    goal: "See the program run in the emulator.",
    do: "In <b>Preview</b>, build and run the lab. It compiles on the runner and runs in this browser (avr8js).",
    expect: "The monitor prints <code>UNO-01 blink: LED L on D13</code>, then <code>LED on</code> and <code>LED off</code> every half second.",
    check: { kind: "serial", pattern: "LED on[\\s\\S]*LED off" },
    hints: [
      "Compiling needs the runner: <code>make web</code>, the Standard profile or your course server.",
      "Watch the status line under the buttons: it says when the run starts or why the build failed.",
    ],
    why: "<code>Serial.println</code> sends text over USART0. On a real Uno the ATmega16U2 turns it into USB; in the emulator it goes straight to the monitor.",
  },
  {
    id: "faster",
    goal: "Change the timing and see the effect.",
    do: "Change <code>HALF_PERIOD_MS</code> from 500 to 100 and run the lab again.",
    expect: "Five blinks per second: the lines on the monitor come five times faster.",
    check: { kind: "manual" },
    hints: [
      "It is a constant near the top of <code>main.cpp</code>.",
      "One blink is two halves: 2 × 100 ms = 200 ms, so five per second.",
    ],
    why: "<code>delay()</code> stops the program for that many milliseconds; a whole blink lasts twice the half period.",
    diff: "- const unsigned long HALF_PERIOD_MS = 500;\n+ const unsigned long HALF_PERIOD_MS = 100;",
  },
  {
    id: "board",
    goal: "Run the same program on a real Uno, if you have one.",
    do: "Upload with PlatformIO and open the monitor at 115200 baud.",
    expect: "The LED L blinks and the monitor shows the same lines as the emulator.",
    check: { kind: "manual" },
    hints: [
      "Nothing on the monitor? Check the baud rate: 115200.",
      "Only one program may have the serial port open at a time.",
    ],
    why: "D13 also drives the LED L through a buffer on the board, so it still works as a normal output for your own circuits.",
  },
];

export const ESP32_HELLO: readonly GuidedStep[] = [
  {
    id: "plug",
    goal: "Get the board ready.",
    do: "Nothing to wire. Keep the cable in the <code>COM</code> port.",
    expect: "The red power LED is on.",
    check: { kind: "manual" },
    hints: ["Use a data cable: some USB-C cables only charge."],
    why: "The serial monitor reads the board through the port labelled <code>COM</code>.",
    link: { to: "/lessons/00", label: "Lab 00: plug in and find the board" },
  },
  {
    id: "flash",
    goal: "Flash your first program and open the monitor.",
    do: "Run the command above. Wait for <code>Hard resetting via RTS pin…</code>.",
    expect: "The monitor shows the <b>ESP32 identity card</b>: chip, flash, PSRAM, free heap, MAC and SDK.",
    check: { kind: "manual" },
    hints: [
      "“Failed to connect”? Hold BOOT, tap RST, release BOOT, then flash again.",
      "The program waits 1.5 s before printing, so the monitor has time to connect.",
    ],
    why: "<code>setup()</code> opens the serial port, waits 1.5 s and prints the card once, asking the chip itself.",
  },
  {
    id: "card",
    goal: "Check that the chip is the one you bought.",
    do: "Read the flash and PSRAM lines of the card.",
    expect: "Flash says <b>16 MB</b> and PSRAM about <b>8 MB</b>: the N16R8 part.",
    check: { kind: "manual" },
    hints: [
      "The program warns on the monitor if there is no PSRAM or less than 16 MB of flash.",
      "No PSRAM usually means the board setting in <code>platformio.ini</code> is not an R8 board.",
    ],
    why: "<code>ESP.getFlashChipSize()</code> and <code>ESP.getPsramSize()</code> read the sizes from the chip, so the card shows what is really there.",
    link: { to: "/datasheet", label: "The ESP32-S3 datasheet pages: memory" },
  },
  {
    id: "rainbow",
    goal: "See the on-board RGB LED driven by your code.",
    do: "Watch the RGB LED next to the chip.",
    expect: "A slow rainbow of colours.",
    check: { kind: "manual" },
    hints: ["No colour on the LED? Some boards wire it to GPIO 38: change <code>PIN_RGB</code> in <code>kit/include/pins.h</code>."],
    why: "<code>rgbLedWrite</code> speaks the LED's WS2812 protocol on one GPIO (48 here). <code>millis()</code> lets <code>loop()</code> do things every N ms without freezing in <code>delay()</code>.",
  },
  {
    id: "leave",
    goal: "Leave the monitor cleanly.",
    do: "Press <code>Ctrl+C</code> to leave the monitor.",
    expect: "The command line comes back; the board keeps running its program.",
    check: { kind: "manual" },
    hints: ["The next lab flashes over the same port: the monitor must be closed first."],
    why: "Only one program can hold the serial port: closing the monitor frees it for the next upload.",
  },
];

export const ST_21: readonly GuidedStep[] = [
  {
    id: "project",
    goal: "Start a project for this board.",
    do: "In CubeMX create a NUCLEO-G474RE project with the STM32CubeG4 HAL1 package.",
    expect: "A project with the board's default pins and clock.",
    check: { kind: "manual" },
    hints: ["Start from the board selector (NUCLEO-G474RE), not from the bare chip, so the board's pins come set."],
    why: "CubeMX writes the start-up code (clock, pins, peripherals), so your own code starts in <code>main()</code>.",
    link: { to: "/boards/nucleo-g474re", label: "The NUCLEO-G474RE's pins and documents" },
  },
  {
    id: "route",
    goal: "Send TIM3 channel 1 to a pin.",
    do: "Pinout: TIM3 ▸ PWM Generation CH1, up-counting, auto-reload preload on, PWM mode 1, pulse 250, active high. Check that PA6 shows <code>TIM3_CH1</code> (AF2).",
    expect: "PA6 (D12 on the Arduino header) is marked <code>TIM3_CH1</code>.",
    check: { kind: "manual" },
    hints: [
      "If CubeMX puts the channel on another pin, click PA6 and pick <code>TIM3_CH1</code> there.",
      "PB4 (D5) can carry the same channel: see the PB4 variant of this lab.",
    ],
    why: "A pin can take one of several alternate functions; AF2 connects PA6 to TIM3's channel 1.",
  },
  {
    id: "clock",
    goal: "Predict the PWM frequency before you measure it.",
    do: "Clock Configuration: read the real TIM3 kernel clock and recompute PSC and ARR from it (example: 170 MHz, PSC = 169, ARR = 999 → 1 kHz).",
    expect: "Your PSC and ARR give 1 kHz with the clock CubeMX shows.",
    check: { kind: "manual" },
    hints: [
      "The timer divides by PSC + 1, not by PSC.",
      "f = f_TIM / ((PSC + 1) · (ARR + 1)): 170 MHz / (170 · 1000) = 1 kHz.",
    ],
    why: "The prescaler slows the timer clock, and the counter counts ARR + 1 ticks per period: the two divisions multiply.",
  },
  {
    id: "code",
    goal: "Add the lab's code and run it.",
    do: "Generate code, add <code>pwm_demo()</code> after <code>MX_TIM3_Init()</code>, then build and debug over ST-LINK.",
    expect: "It builds without errors and starts on the board (or in Preview's emulator).",
    check: { kind: "manual" },
    hints: [
      "Put the call inside a <code>USER CODE</code> block, so CubeMX keeps it when it regenerates.",
      "<code>pwm_demo()</code> never returns: it loops changing the duty.",
    ],
    why: "<code>pwm_demo()</code> starts the PWM output and sets the compare value for 25, 50 and 75 % of the period, one second each.",
    diff: "  MX_TIM3_Init();\n  /* USER CODE BEGIN 2 */\n+ pwm_demo();\n  /* USER CODE END 2 */",
  },
  {
    id: "measure",
    goal: "Check frequency and duty with an instrument.",
    do: "Measure on the scope: 1 kHz, and a duty that steps 25 → 50 → 75 % once per second.",
    expect: "1 kHz on PA6; the duty changes every second.",
    check: { kind: "manual" },
    hints: [
      "No PWM? Check the pin's alternate function, the channel and the output enable.",
      "Wrong frequency? Recheck the PSC + 1 convention and the APB timer clock.",
    ],
    why: "The duty is the compare value over ARR + 1: the frequency stays, only the high time changes.",
  },
];

export const RPI_21: readonly GuidedStep[] = [
  {
    id: "install",
    goal: "Prepare the Raspberry Pi.",
    do: "Install the system packages; use BCM numbering in the code and check the pinout on your exact board.",
    expect: "The packages install, and you know which physical pin is GPIO17 (pin 11).",
    check: { kind: "manual" },
    hints: ["BCM numbers are the chip's GPIO numbers, not the header's pin numbers."],
    why: "GPIO Zero names pins by their BCM (GPIO) number; the physical position on the header is a different number.",
    link: { to: "/boards/raspberry-pi-5", label: "The header pinout of the Raspberry Pi" },
  },
  {
    id: "run",
    goal: "Toggle a pin on fixed deadlines.",
    do: "With the power removed, wire the LED and the analyser. Boot and run the program without background load.",
    expect: "The LED toggles about every 10 ms (a 50 Hz square wave when no period is skipped) and <code>timing.csv</code> fills.",
    check: { kind: "manual" },
    hints: [
      "Wire with the power removed, and check the LED's polarity.",
      "Alternative pin: <code>MARKER_GPIO</code> 22, physical pin 15.",
    ],
    why: "The program sleeps until an absolute deadline every 10 ms, instead of 10 ms after each toggle, so errors do not add up.",
  },
  {
    id: "load",
    goal: "See what other work on Linux does to your timing.",
    do: "Run it again during CPU and disk activity, with the same sampling configuration.",
    expect: "More lateness, and some skipped periods in <code>timing.csv</code>.",
    check: { kind: "manual" },
    hints: ["Keep the same period and sample count, so the two runs compare."],
    why: "Linux gives no latency guarantee: other work can delay your process past a deadline.",
  },
  {
    id: "compare",
    goal: "Check the program's timestamps against the pin itself.",
    do: "Compare the period errors in <code>timing.csv</code> with the physical GPIO transition intervals.",
    expect: "You can give the largest lateness and the skipped periods, and they agree with the analyser.",
    check: { kind: "manual" },
    hints: ["<code>lateness_ns</code> and <code>skipped</code> are columns of <code>timing.csv</code>."],
    why: "The CSV says when the program toggled; the analyser shows when the pin really changed.",
  },
];

// Etapa 14.3: RPI-22, the first Pi lab with an automatic check, because it prints. From
// lab_projects/09_expanded/RPI-22/main.py and its README (half VREF reads a code near 512).
// In the browser the MCP3008 is sim-core's model and the potentiometer is the CH0 slider.
export const RPI_22: readonly GuidedStep[] = [
  {
    id: "read",
    goal: "Know what the program asks the ADC.",
    do: "Open the lab's code and find <code>read_code()</code> and the line that prints.",
    expect: "It sends three bytes, <code>[1, (8 | channel) &lt;&lt; 4, 0]</code>, takes the 10-bit code from the last two, and prints the mean of 16 codes and its voltage.",
    check: { kind: "manual" },
    hints: [
      "The first byte is the start bit; the second says single-ended and which channel.",
      "<code>(rx[1] &amp; 3) &lt;&lt; 8</code> takes the two high bits of the code.",
    ],
    why: "The Raspberry Pi has no analog inputs: an external ADC on SPI does the conversion and the Pi reads the number.",
    link: { to: "/boards/raspberry-pi-5", label: "The header pinout: SPI0 is GPIO8 to GPIO11" },
  },
  {
    id: "run",
    goal: "Read half of VREF.",
    do: "In <b>Preview</b>, leave the potentiometer on CH0 at 1.65 V (half of 3.3 V) and run the program.",
    expect: "The console prints a line like <code>512.00,1.6500</code> every 0.1 s: a code near 512, the voltage next to it.",
    check: { kind: "serial", pattern: "(?:^|\\n)5[01]\\d\\.\\d{2},1\\.6\\d{3}" },
    hints: [
      "Each line is <code>mean,volts</code>.",
      "Half of VREF gives half of 1024 codes.",
    ],
    why: "The MCP3008's code is 1024 × VIN / VREF, so 1.65 V with VREF at 3.3 V gives 512.",
  },
  {
    id: "compare",
    goal: "Check the conversion at five positions.",
    do: "Move the potentiometer to five positions and note the mean code and the voltage each time. On the board, measure each with a multimeter too.",
    expect: "A table of voltage, mean code, converted voltage and residual; on the real board the residuals come from the device and the source.",
    check: { kind: "manual" },
    hints: ["Use the two ends and three points between them."],
    why: "Comparing with an independent meter is how you know the reference voltage and the wiring are right.",
  },
];
