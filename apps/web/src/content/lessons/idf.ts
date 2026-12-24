import type { LessonEntry } from "@/domain/lesson";
import { FOC_LESSON } from "./foc";

// The ESP-IDF track, on the ESP32-S3 DevKitC-1: labs ESP-21…ESP-26 of the course's firmware
// handbook (packs/courses/firmware-v9/source/expanded/04.tex). The code tab shows the handbook's
// own C sources (lab_projects/09_expanded/ESP-2x, collected by tools/firmware/handbook.ts). The
// handbook states these examples have not yet been built or run on hardware: so does `status`.
// Pins are the handbook's defaults; its alternative wiring is in each note.

const STATUS = "from the handbook, not yet built";
const dir = (id: string) => `packs/courses/firmware-v9/source/lab_projects/09_expanded/${id}`;
const idf = (id: string) => `cd ${dir(id)} && idf.py set-target esp32s3 && idf.py -p PORT flash monitor`;
const GND_L = { pin: "GND", idx: 21, role: "GND", side: "L", kind: "gnd" } as const;

export const idfLessons: readonly LessonEntry[] = [
  {
    kind: "lesson",
    id: "ESP-21",
    track: "idf",
    title: "GPIO interrupt",
    status: STATUS,
    heading: "GPIO interrupt to a bounded FreeRTOS queue",
    goal: "Keep the interrupt short: the ISR only queues the edge, and a FreeRTOS task debounces it and drives the LED. Measure queue loss instead of working inside the interrupt.",
    learn: ["GPIO interrupts", "ISR-safe queues", "debouncing", "FreeRTOS tasks"],
    usb: true,
    pins: [
      { pin: "4", role: "button", side: "L", kind: "btn" },
      { pin: "5", role: "LED +", side: "L" },
      GND_L,
    ],
    cmd: idf("ESP-21"),
    code: "ESP-21",
    wiring: {
      rows: [
        ["GPIO 4", "push button → GND", "internal pull-up on; an external pull-up is optional"],
        ["GPIO 5", "470 Ω → LED (+), LED (−) → GND", "shows each handled event"],
      ],
    },
    steps: [
      "Build and flash with the ESP-IDF 6.1 branch.",
      "Wire the button and the LED with the board unplugged.",
      "Press the button slowly, then quickly, and watch what the queue consumer prints.",
      "With a logic analyser, look at the switch's physical bounce.",
      "Compare the LED changes with the presses you meant, and measure how long the bounce lasts.",
    ],
    note: "The consumer applies a simple time gate, not a validated stable-level debounce: fine for a button, not for an encoder. The listing does not count dropped events yet; adding an ISR-safe counter is the exercise. Alternative wiring: <code>BUTTON_GPIO</code> 6 and <code>LED_GPIO</code> 7. Keep off the strapping, flash and USB pins.",
  },
  {
    kind: "lesson",
    id: "ESP-22",
    track: "idf",
    title: "Calibrated ADC",
    status: STATUS,
    heading: "Calibrated ADC one-shot measurement",
    goal: "Read a voltage with the ADC OneShot driver and curve-fitting calibration (not the removed legacy API), and check it against a multimeter across the range.",
    goalCheck: ["mean, standard deviation and largest residual against the DMM"],
    learn: ["ADC OneShot", "attenuation", "calibration schemes", "measurement residuals"],
    usb: true,
    pins: [
      { pin: "1", role: "ADC in", side: "R" },
      { pin: "GND", idx: 0, role: "GND", side: "R", kind: "gnd" },
    ],
    cmd: idf("ESP-22"),
    code: "ESP-22",
    wiring: {
      rows: [
        ["GPIO 1 (ADC1 CH0)", "adjustable source, start near 0.5 V", "never above the attenuation's range"],
        ["GND", "source GND and DMM COM", "common reference"],
        ["GPIO 1", "DMM V input", "the reference reading"],
      ],
    },
    steps: [
      "Check the ADC range for the chosen attenuation in the ESP32-S3 datasheet.",
      "Select the esp32s3 target and build.",
      "Start with a known, safe input; log the raw code and the calibrated millivolts.",
      "Repeat for at least five voltages across the valid range.",
      "Plot measured millivolts against the DMM and report the mean, the standard deviation and the largest residual.",
    ],
    note: "Saturated readings: lower the source and check the attenuation. No calibration handle: record the error and check eFuse support rather than converting with an arbitrary 3.3 V. ADC2 shares resources with Wi-Fi, which is why this lab uses ADC1. Alternative wiring: <code>ADC_GPIO</code> 4 (ADC1 CH3).",
  },
  {
    kind: "lesson",
    id: "ESP-23",
    track: "idf",
    title: "SPI external ADC",
    status: STATUS,
    heading: "SPI external ADC and chip-select transactions",
    goal: "Read an MCP3008 over the ESP-IDF SPI master driver, the same converter as the Raspberry Pi lab, and see the whole transaction framed by chip select.",
    goalCheck: ["about 512 at half VREF", "MOSI sends 01 80 00 for channel 0"],
    learn: ["SPI bus and devices", "SPI mode 0", "chip select framing", "logic analyser triggers"],
    usb: true,
    pins: [
      { pin: "3V3", idx: 0, role: "3V3", side: "L", kind: "power" },
      { pin: "10", role: "CS", side: "L" },
      { pin: "11", role: "MOSI", side: "L" },
      { pin: "12", role: "SCLK", side: "L" },
      { pin: "13", role: "MISO", side: "L" },
      GND_L,
    ],
    cmd: idf("ESP-23"),
    code: "ESP-23",
    wiring: {
      rows: [
        ["3V3", "MCP3008 VDD and VREF", "decouple close to the chip"],
        ["GND", "MCP3008 AGND and DGND", "both grounds"],
        ["GPIO 12", "CLK", "SPI2 SCLK"],
        ["GPIO 11", "DIN", "MOSI"],
        ["GPIO 13", "DOUT", "MISO"],
        ["GPIO 10", "CS/SHDN", "chip select"],
        ["CH0", "potentiometer wiper", "between GND and VREF"],
      ],
    },
    steps: [
      "Wire the ADC using the package pin numbers from its datasheet.",
      "Keep SPI mode 0 and start at 500 kHz.",
      "Build and run; compare the result with the Raspberry Pi implementation.",
      "Trigger a logic analyser on CS and inspect the three bytes of each transfer.",
    ],
    note: "Check the mode, swapped MOSI/MISO and the CS mapping first. On a custom PCB, check the pin mapping and the flash/PSRAM constraints instead of reusing the DevKit pin list. Alternative wiring: <code>SPI_CS</code> 7, or move the bus as a group to MOSI 15, MISO 16, SCLK 17.",
  },
  {
    kind: "lesson",
    id: "ESP-24",
    track: "idf",
    title: "GPTimer tick",
    status: STATUS,
    heading: "GPTimer hardware tick and task notification",
    goal: "Use a hardware timer as a periodic event source and tell its trigger apart from the application's response.",
    goalLine: "1 MHz resolution · 1000 ticks per alarm → 1 ms; the marker toggles at 500 Hz",
    learn: ["GPTimer", "alarm callbacks", "task notifications", "service jitter"],
    usb: true,
    pins: [{ pin: "5", role: "marker", side: "L" }, GND_L],
    cmd: idf("ESP-24"),
    code: "ESP-24",
    wiring: {
      rows: [
        ["GPIO 5", "logic analyser channel", "task-service marker, 3.3 V"],
        ["GND", "analyser ground", "common reference"],
      ],
    },
    steps: [
      "Build and flash the example.",
      "Capture the marker output with a logic analyser.",
      "Measure the real intervals and look for missed service events.",
      "Notification counts above one mean the task was late: one marker edge then stands for several alarms.",
    ],
    note: "The marker shows when the task ran, not the hardware alarm edge. Large jitter usually comes from task contention, not from the timer; a timer in a bad state usually means register, enable and start happened in the wrong order. Alternative wiring: <code>MARKER_GPIO</code> 7; the timing does not change.",
  },
  {
    kind: "lesson",
    id: "ESP-25",
    track: "idf",
    title: "UART framing",
    status: STATUS,
    heading: "UART framed messages with bounded receive",
    goal: "Exchange newline-framed messages with a gateway over UART1: recover from overflow and never block forever.",
    goalLine: "115200 baud → a bit lasts about 8.68 µs",
    learn: ["UART driver and ring buffer", "framing", "overflow recovery", "3.3 V signalling"],
    usb: true,
    pins: [{ pin: "17", role: "TX", side: "L" }, { pin: "18", role: "RX", side: "L" }, GND_L],
    cmd: idf("ESP-25"),
    code: "ESP-25",
    wiring: {
      rows: [
        ["GPIO 17 (TX)", "adapter RX", "crossed"],
        ["GPIO 18 (RX)", "adapter TX", "crossed"],
        ["GND", "adapter GND", "common ground; do not connect the adapter's 5 V"],
      ],
    },
    steps: [
      "Keep the USB debug console separate from the UART1 data.",
      "Build the project and attach a 3.3 V USB-UART adapter at 115200 8N1, no flow control.",
      "From a serial terminal set to LF or CRLF, send <code>hello</code>: expect <code>RX hello</code>.",
      "Send more than 63 bytes, then a short valid line: expect <code>ERR overflow</code>, then a normal reply.",
    ],
    note: "Garbled text: check the baud rate, the common ground and 3.3 V levels. No reply: check the TX/RX crossover and that the terminal sends LF. Never connect RS-232 levels directly. Alternative wiring: <code>UART_TX</code> 15 and <code>UART_RX</code> 16; keep off USB pins 19/20 and the console's UART0.",
  },
  {
    kind: "lesson",
    id: "ESP-26",
    track: "idf",
    title: "NVS settings",
    status: STATUS,
    heading: "NVS persistent configuration and safe defaults",
    goal: "Keep a bounded sample-rate setting in non-volatile storage, with a safe default, and write it only when it changes.",
    goalCheck: ["first boot prints 100, the next boot 200", "a request outside 10…1000 is rejected"],
    learn: ["NVS namespaces", "defaults and bounds", "explicit commits", "flash wear"],
    usb: true,
    pins: [],
    cmd: idf("ESP-26"),
    code: "ESP-26",
    steps: [
      "Build and flash. With the key absent, the first boot loads 100 Hz.",
      "Change the requested value in the example and reflash without erasing NVS.",
      "Reboot and check the persisted value.",
      "Request a value out of range and confirm it is rejected.",
    ],
    note: "Values vanish? Check the partition table and whether your flash command erases all of flash. An initialisation error is not permission to erase stored settings: production firmware needs an authorised recovery path. Nothing secret is stored in this lab.",
  },
  FOC_LESSON,
];
