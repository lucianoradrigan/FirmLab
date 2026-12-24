import type { LessonEntry } from "@/domain/lesson";
import { GUIDED } from "@/content/guided";
import { OBJECT_LESSONS } from "./objects";
import { LINE_LESSONS } from "./line-labs";
import { SYSTEM_LESSONS } from "./systems";

// The Arduino track, on the Arduino Uno R3 (packs/boards/arduino-uno-r3, a board kit): five first
// labs with the Arduino AVR core. Code: packs/firmware/arduino-uno-r3/labs/UNO-0x/src/main.cpp,
// our own; the runner builds it to a .hex that runs in the browser in avr8js (Etapa 11.2).
// Pins: the Uno's header labels (D13, A0…) on the ATmega328P's ports (PB5, PC0…); the left
// column of the pinout is the digital headers (SCL…D8, then D7…D0), the right one the power,
// analog and ICSP headers.

const STATUS = "emulated in the browser (avr8js) · not yet run on a board";
const UPLOAD = "PlatformIO ▸ Upload · then Monitor at 115200 baud";
const GND_L = { pin: "GND", idx: 3, role: "GND", side: "L", kind: "gnd" } as const; // next to AREF
const GND_R = { pin: "GND", idx: 5, role: "GND", side: "R", kind: "gnd" } as const; // power header
const FIVE_V = { pin: "5V", idx: 4, role: "5 V", side: "R", kind: "power" } as const;

const line = (...ids: string[]) => LINE_LESSONS.filter((l) => ids.includes(l.id));

export const arduinoLessons: readonly LessonEntry[] = [
  {
    kind: "lesson",
    id: "UNO-01",
    track: "arduino",
    title: "Blink",
    status: STATUS,
    heading: "Blink the LED L on D13",
    goal: "Drive the on-board LED L from D13 (PB5) once per second and print each change on the serial monitor, through the ATmega16U2's USB-serial bridge.",
    goalLine: "500 ms on · 500 ms off",
    learn: ["pinMode and digitalWrite", "the Arduino setup and loop", "USART0 at 115200 baud", "the LED L buffer"],
    usb: true,
    pins: [{ pin: "PB5", role: "LED L", side: "L" }],
    cmd: UPLOAD,
    preview: { widget: "uno-run" },
    code: "UNO-01",
    wiring: {
      rows: [
        ["USB-B", "your computer", "power, upload and the serial monitor"],
        ["D13 (PB5)", "LED L on the board", "no wires to add"],
      ],
    },
    guided: GUIDED["UNO-01"],
    steps: [
      "Open the lab's code: <code>setup()</code> makes D13 an output and opens the serial port; <code>loop()</code> switches the LED every 500 ms.",
      "Run it in the emulator: the LED L blinks and the monitor prints <code>LED on</code> / <code>LED off</code>.",
      "Change <code>HALF_PERIOD_MS</code> to 100 and run it again: five blinks per second.",
      "On a real Uno: upload with PlatformIO and open the monitor at 115200 baud.",
    ],
    note: "Nothing on the monitor? Check the baud rate (115200) and that only one program has the port open. D13 also carries the LED's buffer input: it still works as a normal output for your own circuits.",
  },
  {
    kind: "lesson",
    id: "UNO-02",
    track: "arduino",
    title: "Serial commands",
    status: STATUS,
    heading: "A command line on the serial port",
    goal: "Read lines from USART0 byte by byte into a bounded buffer and answer the commands <code>on</code>, <code>off</code>, <code>blink N</code> and <code>status</code>.",
    learn: ["Serial.available and Serial.read", "line buffering", "bounded input", "string comparison in C"],
    usb: true,
    pins: [
      { pin: "PD0", role: "RX", side: "L" },
      { pin: "PD1", role: "TX", side: "L" },
      { pin: "PB5", role: "LED L", side: "L" },
    ],
    cmd: UPLOAD,
    preview: { widget: "uno-run" },
    code: "UNO-02",
    wiring: {
      rows: [
        ["USB-B", "your computer", "115200 8N1, line ending: newline"],
        ["D0 / D1 (PD0 / PD1)", "ATmega16U2 bridge", "keep them free while the USB serial is in use"],
      ],
    },
    guided: GUIDED["UNO-02"],
    steps: [
      "Run the lab and type <code>status</code> and Enter in the monitor: it reports the LED and the uptime.",
      "Try <code>on</code>, <code>off</code> and <code>blink 3</code>; then an unknown command.",
      "Paste a line longer than 31 characters: the program drops it and says so instead of writing past the buffer.",
      "Add a command of your own, for example <code>toggle</code>.",
    ],
    note: "D0 and D1 are the same USART the USB bridge uses: wiring something to them while the monitor is open garbles both. The 64-byte receive buffer of the Arduino core fills if <code>loop()</code> blocks for long (as <code>blink</code> does).",
  },
  {
    kind: "lesson",
    id: "UNO-03",
    track: "arduino",
    title: "PWM fade",
    status: STATUS,
    heading: "Fade an LED with PWM on D9",
    goal: "Fade an LED on D9 up and down with Timer1's hardware PWM (OC1A, about 490 Hz) by changing its 8-bit duty cycle every 20 ms.",
    goalLine: "duty = value / 255 · 0 → 255 → 0",
    learn: ["analogWrite and PWM", "Timer1 and OC1A", "duty cycle", "which Uno pins do PWM"],
    usb: true,
    pins: [{ pin: "PB1", role: "PWM", side: "L" }, GND_L],
    cmd: UPLOAD,
    preview: { widget: "uno-run" },
    code: "UNO-03",
    wiring: {
      rows: [
        ["D9 (PB1, OC1A)", "220 Ω → LED (+)", "the PWM output"],
        ["LED (−)", "GND", "next to AREF"],
      ],
    },
    guided: GUIDED["UNO-03"],
    steps: [
      "Wire the LED and its resistor to D9 (in the emulator, watch the pin's duty).",
      "Run the lab: the duty goes 0 → 100 % → 0 in about 2 seconds, and the monitor prints the ends.",
      "Change <code>STEP</code> and <code>STEP_MS</code> and see the fade speed change.",
      "Move the LED to D10 (OC1B) and change <code>PWM_PIN</code>: the same timer, its other output.",
    ],
    note: "Only D3, D5, D6, D9, D10 and D11 have PWM on the Uno. D5 and D6 run near 980 Hz (Timer0, which also keeps <code>millis()</code>); the others near 490 Hz.",
  },
  {
    kind: "lesson",
    id: "UNO-04",
    track: "arduino",
    title: "Button",
    status: STATUS,
    heading: "A button with the internal pull-up",
    goal: "Read a push button from D2 to GND with the ATmega328P's internal pull-up, debounce it in software, and toggle the LED L on each press.",
    learn: ["INPUT_PULLUP", "active-low inputs", "software debouncing", "edge detection"],
    usb: true,
    pins: [{ pin: "PD2", role: "button", side: "L", kind: "btn" }, GND_L, { pin: "PB5", role: "LED L", side: "L" }],
    cmd: UPLOAD,
    preview: { widget: "uno-run" },
    code: "UNO-04",
    wiring: {
      rows: [
        ["D2 (PD2)", "push button, one side", "the input (pull-up inside the chip)"],
        ["push button, other side", "GND", "pressed pulls D2 to 0 V"],
      ],
    },
    guided: GUIDED["UNO-04"],
    steps: [
      "Wire the button between D2 and GND; no resistor is needed.",
      "Run the lab and press the button: the LED L toggles and the monitor counts the presses.",
      "Set <code>DEBOUNCE_MS</code> to 0 and press quickly on a real button: some presses count twice.",
      "Change the code so the LED stays on only while the button is held.",
    ],
    note: "Released reads HIGH (the pull-up), pressed reads LOW. Never wire a button from a pin straight to 5 V without a resistor while the pin may be an output.",
  },
  {
    kind: "lesson",
    id: "UNO-05",
    track: "arduino",
    title: "ADC on A0",
    status: STATUS,
    heading: "Read a potentiometer on A0",
    goal: "Read a potentiometer on A0 with the 10-bit ADC five times a second and print the count and the voltage, with AVcc (5 V) as the reference.",
    goalLine: "V = count × 5.0 / 1023",
    learn: ["analogRead", "10-bit ADC", "voltage dividers", "reference voltage"],
    usb: true,
    pins: [{ pin: "PC0", role: "wiper", side: "R" }, FIVE_V, GND_R],
    cmd: UPLOAD,
    preview: { widget: "uno-run" },
    code: "UNO-05",
    wiring: {
      rows: [
        ["potentiometer, one end", "5V", "the top of the divider"],
        ["potentiometer, wiper", "A0 (PC0)", "the voltage you read"],
        ["potentiometer, other end", "GND", "the bottom of the divider"],
      ],
    },
    guided: GUIDED["UNO-05"],
    steps: [
      "Wire the potentiometer as a divider between 5V and GND, with the wiper on A0.",
      "Run the lab and turn the knob (in the emulator, move the A0 slider): the count goes 0 … 1023.",
      "Check the conversion: at the middle the count is near 512 and the voltage near 2.5 V.",
      "Average eight readings before printing and compare how steady the value is.",
    ],
    note: "The ADC measures against its reference: if the 5 V rail sags (a weak USB port), every reading shifts with it. Inputs above 5 V or below 0 V damage the pin.",
  },
  // Línea T, T6: the serial line, and the motor after the project labs.
  ...line("UNO-06", "UNO-07"),
  // Etapa 23.6: project labs, one recognisable object each, with the parts of Etapa 23. The same
  // main.cpp builds for Arduino-ESP32 and STM32duino (packs/firmware/{esp32-arduino,
  // nucleo-g474re-arduino}/labs/OBJ-0x); the Uno version runs here with its parts live.
  ...OBJECT_LESSONS,
  ...line("OBJ-07"),
  ...SYSTEM_LESSONS,
];
