import type { PartPlan, PinRef } from "./plan";

// Etapa 23.4: the code of the parts of Etapa 23 in a generated project, the same ideas as their
// examples (packs/firmware/parts) on whichever pins the project wired. One function per family;
// each part gives its helpers (shared by every part of the model: two servos, one helper), the
// lines of setup and the lines of the loop. A part with a signal not wired yet gets a note
// instead of code.

/** The models with code of their own (relay and active buzzer are plain outputs, the LDR an ADC). */
export const CODE_MODELS = ["servo", "dc-motor", "buzzer-passive", "ws2812", "hc-sr04", "keypad", "stepper", "servo-continuous"] as const;
export type CodeModel = (typeof CODE_MODELS)[number];

export interface PartCode {
  /** Helper functions by key: written once per program. */
  readonly helpers: ReadonlyMap<string, readonly string[]>;
  readonly globals: readonly string[];
  readonly setup: readonly string[];
  readonly loop: readonly string[];
  readonly notes: readonly string[];
  /** Python: names to import from gpiozero; C: headers. */
  readonly imports: readonly string[];
}

const up = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
const SIGNALS: Readonly<Record<CodeModel, readonly string[]>> = {
  servo: ["SIGNAL"],
  "dc-motor": ["AIN1", "AIN2", "PWMA", "STBY"],
  "buzzer-passive": ["IN"],
  ws2812: ["DIN"],
  "hc-sr04": ["TRIG", "ECHO"],
  stepper: ["IN1", "IN2", "IN3", "IN4"],
  "servo-continuous": ["SIGNAL"],
  keypad: ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"],
};
/** LEDs of a generated strip: few, and dim (see the strip's safety notes). */
export const STRIP_LEDS = 8;

/** Línea T, T2b.9: the half steps of a 28BYJ-48, bit 0 on IN1 (one coil, two, one…). */
const HALF_STEPS = "{0x1, 0x3, 0x2, 0x6, 0x4, 0xC, 0x8, 0x9}";
/** Half steps of each move: an eighth of a turn (the real gearbox gives 4076 in a turn). */
const EIGHTH = 510;
/** A continuous servo: still, one way, still, the other. */
const SPIN_US = "{1500, 1300, 1500, 1700}";

class Builder {
  readonly helpers = new Map<string, readonly string[]>();
  readonly globals: string[] = [];
  readonly setup: string[] = [];
  readonly loop: string[] = [];
  readonly notes: string[] = [];
  readonly imports = new Set<string>();
  helper(key: string, lines: readonly string[]) {
    if (!this.helpers.has(key)) this.helpers.set(key, lines);
  }
  done(): PartCode {
    return { helpers: this.helpers, globals: this.globals, setup: this.setup, loop: this.loop, notes: this.notes, imports: [...this.imports] };
  }
}

/** Whether every signal of the part is wired: if not, a note and no code. */
function wired(p: PartPlan, model: CodeModel, b: Builder): boolean {
  const missing = SIGNALS[model].filter((s) => !p.pins[s]);
  if (missing.length) b.notes.push(`${p.title} (${p.name}): faltan los pines de ${missing.join(", ")}; el código de la pieza se escribe cuando estén cableados.`);
  return missing.length === 0;
}

export type ArduinoCore = "avr" | "esp32" | "stm32";

/** Arduino (the Uno, Arduino-ESP32 and STM32duino): `p` is the part, `seq` the loop's counter. */
const SERVO_ARDUINO: readonly string[] = [
 "// Servo: un pulso de 1 a 2 ms cada 20 ms (50 Hz), hecho a mano para que sirva en cualquier pin",
 "// y en cualquier núcleo. Mantiene el pulso `ms` milisegundos (el servo llega y se queda).",
 "static void servo_hold(uint32_t pin, uint16_t us, uint16_t ms) {",
 "  for (uint16_t t = 0; t < ms; t += 20) {",
 "    digitalWrite(pin, HIGH);",
 "    delayMicroseconds(us);",
 "    digitalWrite(pin, LOW);",
 "    delay((20000u - us) / 1000u);",
 "    delayMicroseconds((20000u - us) % 1000u);",
 "  }",
 "}",
 "",
];
const SERVO_IDF: readonly string[] = [
 "/* Servo: un pulso de 1 a 2 ms cada 20 ms (50 Hz), con esperas en µs. Mantiene el pulso `ms` ms. */",
 "static void servo_hold(int pin, uint32_t us, uint32_t ms) {",
 "    for (uint32_t t = 0; t < ms; t += 20) {",
 "        gpio_set_level(pin, 1);",
 "        esp_rom_delay_us(us);",
 "        gpio_set_level(pin, 0);",
 "        esp_rom_delay_us(20000 - us);",
 "    }",
 "}",
 "",
];
const SERVO_STM32: readonly string[] = [
 "/* Servo: un pulso de 1 a 2 ms cada 20 ms (50 Hz). Mantiene el pulso `ms` ms. */",
 "static void servo_hold(GPIO_TypeDef *port, uint16_t pin, uint32_t us, uint32_t ms) {",
 "    for (uint32_t t = 0; t < ms; t += 20) {",
 "        HAL_GPIO_WritePin(port, pin, GPIO_PIN_SET);",
 "        delay_us(us);",
 "        HAL_GPIO_WritePin(port, pin, GPIO_PIN_RESET);",
 "        delay_us(20000 - us);",
 "    }",
 "}",
 "",
];

export function arduinoParts(parts: readonly PartPlan[], core: ArduinoCore): PartCode {
  const b = new Builder();
  for (const p of parts) {
    const model = p.model;
    if (!model || !wired(p, model, b)) continue;
    const M = (s: string) => `${up(p.name)}_${up(s)}`;
    const n = p.name;
    switch (model) {
      case "servo":
        b.helper("servo", SERVO_ARDUINO);
        b.setup.push(`  pinMode(${M("SIGNAL")}, OUTPUT);   // ${p.title}: su propia fuente de 5 V, GND común`);
        b.loop.push(
          `  {   // ${p.title}: 0, 45, 90, 135 y 180 grados`,
          "    const uint16_t deg = (seq % 5u) * 45u;",
          `    servo_hold(${M("SIGNAL")}, 1000u + deg * 1000u / 180u, 400);`,
          `    say("${n}: %u grados\\r\\n", deg);`,
          "  }",
        );
        break;
      case "servo-continuous":
        b.helper("servo", SERVO_ARDUINO);
        b.setup.push(`  pinMode(${M("SIGNAL")}, OUTPUT);   // ${p.title}: su propia fuente de 5 V, GND común`);
        b.loop.push(
          `  {   // ${p.title}: quieto, a un lado, quieto, al otro (el pulso manda la velocidad)`,
          `    static const uint16_t pulses[4] = ${SPIN_US};`,
          `    servo_hold(${M("SIGNAL")}, pulses[seq % 4u], 400);`,
          `    say("${n}: pulso de %u us\\r\\n", pulses[seq % 4u]);`,
          "  }",
        );
        break;
      case "stepper":
        b.helper("stepper", [
          "// Paso a paso 28BYJ-48 con ULN2003: medios pasos, unos 830 por segundo. Una vuelta real son 4076.",
          "static void stepper_turn(const uint8_t pins[4], uint8_t *phase, int half_steps) {",
          `  static const uint8_t seq8[8] = ${HALF_STEPS};`,
          "  for (int i = abs(half_steps); i > 0; i--) {",
          "    *phase = (*phase + (half_steps > 0 ? 1 : 7)) % 8;",
          "    for (uint8_t c = 0; c < 4; c++) digitalWrite(pins[c], (seq8[*phase] >> c) & 1);",
          "    delayMicroseconds(1200);",
          "  }",
          "  for (uint8_t c = 0; c < 4; c++) digitalWrite(pins[c], LOW);   // quieto y sin corriente",
          "}",
          "",
        ]);
        b.globals.push(`static const uint8_t ${n}_in[4] = {${["IN1", "IN2", "IN3", "IN4"].map(M).join(", ")}};`, `static uint8_t ${n}_phase = 0;`);
        b.setup.push(`  for (uint8_t c = 0; c < 4; c++) pinMode(${n}_in[c], OUTPUT);   // ${p.title}: motor con su propia fuente, GND común`);
        b.loop.push(
          `  stepper_turn(${n}_in, &${n}_phase, (seq & 1u) == 0 ? ${EIGHTH} : -${EIGHTH});   // ${p.title}: un octavo de vuelta y vuelta`,
          `  say("${n}: %s\\r\\n", (seq & 1u) == 0 ? "adelante" : "atras");`,
        );
        break;
      case "dc-motor":
        b.setup.push(
          `  pinMode(${M("AIN1")}, OUTPUT);   // ${p.title}: sentido`,
          `  pinMode(${M("AIN2")}, OUTPUT);`,
          `  pinMode(${M("PWMA")}, OUTPUT);   // velocidad (PWM)`,
          `  pinMode(${M("STBY")}, OUTPUT);`,
          `  digitalWrite(${M("STBY")}, HIGH);   // despierta el TB6612FNG`,
        );
        b.loop.push(
          `  {   // ${p.title}: adelante y atrás, a 70 %`,
          "    const bool forward = (seq & 1u) == 0;",
          `    digitalWrite(${M("AIN1")}, forward ? HIGH : LOW);`,
          `    digitalWrite(${M("AIN2")}, forward ? LOW : HIGH);`,
          `    analogWrite(${M("PWMA")}, 180);`,
          `    say("${n}: %s\\r\\n", forward ? "adelante" : "atras");`,
          "  }",
        );
        if (core === "avr" && !["3", "5", "6", "9", "10", "11"].includes(p.pins["PWMA"]?.arduino ?? ""))
          b.notes.push(`${n}.PWMA: el pin ${p.pins["PWMA"]?.label ?? ""} no tiene PWM en el Uno; el motor irá a todo o nada.`);
        break;
      case "buzzer-passive":
        b.setup.push(`  pinMode(${M("IN")}, OUTPUT);   // ${p.title}`);
        b.loop.push(`  tone(${M("IN")}, 440u + (seq % 4u) * 110u, 200);   // ${p.title}: la, si, do#, re`, `  say("${n}: %u Hz\\r\\n", 440u + (seq % 4u) * 110u);`);
        break;
      case "hc-sr04":
        b.helper("hc-sr04", [
          "// HC-SR04: 10 µs en TRIG dispara la medida; ECHO queda en alto lo que tarda el eco (58 µs por cm).",
          "// -1 si no vuelve en 30 ms (más de 4 m o nada delante).",
          "static long hcsr04_cm(uint32_t trig, uint32_t echo) {",
          ...(core === "avr" ? ["  Serial.flush();   // que el envío serie no le robe ciclos a pulseIn"] : []),
          "  digitalWrite(trig, LOW);",
          "  delayMicroseconds(2);",
          "  digitalWrite(trig, HIGH);",
          "  delayMicroseconds(10);",
          "  digitalWrite(trig, LOW);",
          "  const unsigned long us = pulseIn(echo, HIGH, 30000UL);",
          "  return us == 0 ? -1 : (long)((us + 29) / 58);",
          "}",
          "",
        ]);
        b.setup.push(
          `  pinMode(${M("TRIG")}, OUTPUT);   // ${p.title}`,
          `  pinMode(${M("ECHO")}, INPUT);${core === "avr" ? "" : "   // ECHO es de 5 V: por un divisor (1 kΩ / 2 kΩ)"}`,
        );
        b.loop.push(`  say("${n}: %ld cm\\r\\n", hcsr04_cm(${M("TRIG")}, ${M("ECHO")}));`);
        break;
      case "keypad":
        b.helper("keypad", [
          "// Teclado 4×4: una fila en bajo a la vez; la columna que lee bajo (pull-up) dice la tecla.",
          "static const char KEYPAD_KEYS[4][5] = {\"123A\", \"456B\", \"789C\", \"*0#D\"};",
          "static char keypad_scan(const uint32_t rows[4], const uint32_t cols[4]) {",
          "  for (uint8_t r = 0; r < 4; r++) {",
          "    digitalWrite(rows[r], LOW);",
          "    delayMicroseconds(5);",
          "    for (uint8_t c = 0; c < 4; c++)",
          "      if (digitalRead(cols[c]) == LOW) {",
          "        digitalWrite(rows[r], HIGH);",
          "        return KEYPAD_KEYS[r][c];",
          "      }",
          "    digitalWrite(rows[r], HIGH);",
          "  }",
          "  return 0;",
          "}",
          "",
        ]);
        b.globals.push(
          `static const uint32_t ${n}_rows[4] = {${["R1", "R2", "R3", "R4"].map(M).join(", ")}};`,
          `static const uint32_t ${n}_cols[4] = {${["C1", "C2", "C3", "C4"].map(M).join(", ")}};`,
        );
        b.setup.push(
          `  for (uint8_t i = 0; i < 4; i++) {   // ${p.title}`,
          `    pinMode(${n}_rows[i], OUTPUT);`,
          `    digitalWrite(${n}_rows[i], HIGH);`,
          `    pinMode(${n}_cols[i], INPUT_PULLUP);`,
          "  }",
        );
        b.loop.push(
          `  {   // ${p.title}: lee durante la vuelta; una tecla cuenta si sigue apretada 20 ms después`,
          "    const uint32_t until = millis() + PERIOD_MS;",
          "    char last = 0;",
          "    while ((int32_t)(until - millis()) > 0) {",
          `      const char k = keypad_scan(${n}_rows, ${n}_cols);`,
          "      if (k != last) {",
          "        delay(20);",
          `        if (keypad_scan(${n}_rows, ${n}_cols) == k) {`,
          `          if (k) say("${n}: tecla %c\\r\\n", k);`,
          "          last = k;",
          "        }",
          "      }",
          "      delay(5);",
          "    }",
          "  }",
        );
        break;
      case "ws2812":
        stripArduino(p, core, M, b);
        break;
    }
  }
  return b.done();
}

function stripArduino(p: PartPlan, core: ArduinoCore, M: (s: string) => string, b: Builder) {
  const n = p.name;
  const din = p.pins["DIN"] as PinRef;
  b.globals.push(`static uint8_t ${n}_grb[${STRIP_LEDS} * 3];   // ${p.title}: verde, rojo, azul por LED`);
  if (core === "avr") {
    const port = /^P([BCD])(\d)$/.exec(din.id);
    if (!port) {
      b.notes.push(`${n}.DIN: ${din.label} no es un pin de los puertos B, C o D del Uno.`);
      return;
    }
    const [, L, bit] = port;
    b.helper(`ws2812-${n}`, [
      `// ${p.title} en ${din.label} (PORT${L}, bit ${bit}): 20 ciclos por bit a 16 MHz; un 0 baja a los 5 ciclos`,
      "// (0,31 µs) y un 1 a los 13 (0,81 µs). En ensamblador y sin interrupciones: en C el compilador no",
      "// garantiza los ciclos.",
      `static void ${n}_show(void) {`,
      `  const uint8_t *data = ${n}_grb;`,
      `  uint8_t count = sizeof ${n}_grb;`,
      `  const uint8_t hi = PORT${L} | _BV(${bit});`,
      `  const uint8_t lo = PORT${L} & ~_BV(${bit});`,
      "  uint8_t b, bit;",
      "  const uint8_t sreg = SREG;",
      "  cli();",
      "  asm volatile(",
      '      "ld   %[b], %a[p]+   \\n\\t" "ldi  %[bit], 8      \\n\\t"',
      '      "1:                  \\n\\t" "out  %[port], %[hi] \\n\\t" "nop \\n\\t nop \\n\\t nop \\n\\t"',
      '      "sbrs %[b], 7        \\n\\t" "out  %[port], %[lo] \\n\\t" "lsl  %[b]           \\n\\t"',
      '      "nop \\n\\t nop \\n\\t nop \\n\\t nop \\n\\t nop \\n\\t nop \\n\\t"',
      '      "out  %[port], %[lo] \\n\\t" "dec  %[bit]         \\n\\t" "breq 2f             \\n\\t"',
      '      "nop \\n\\t nop \\n\\t" "rjmp 1b             \\n\\t"',
      '      "2:                  \\n\\t" "ld   %[b], %a[p]+   \\n\\t" "ldi  %[bit], 8      \\n\\t"',
      '      "dec  %[n]           \\n\\t" "brne 1b             \\n\\t"',
      '      : [b] "=&r"(b), [bit] "=&d"(bit), [p] "+e"(data), [n] "+r"(count)',
      `      : [port] "I"(_SFR_IO_ADDR(PORT${L})), [hi] "r"(hi), [lo] "r"(lo));`,
      "  SREG = sreg;",
      "  delayMicroseconds(80);   // reset: más de 50 µs en bajo",
      "}",
      "",
    ]);
  } else if (core === "esp32") {
    b.helper(`ws2812-${n}`, [
      `// ${p.title}: el RMT a 10 MHz (0,1 µs por cuenta): un 0 = 4 alto + 8 bajo, un 1 = 8 + 4.`,
      `static rmt_data_t ${n}_symbols[${STRIP_LEDS} * 24];`,
      `static void ${n}_show(void) {`,
      "  size_t k = 0;",
      `  for (uint8_t byte : ${n}_grb)`,
      "    for (uint8_t m = 0x80; m; m >>= 1) {",
      "      const bool one = byte & m;",
      `      ${n}_symbols[k++] = {.duration0 = one ? 8u : 4u, .level0 = 1, .duration1 = one ? 4u : 8u, .level1 = 0};`,
      "    }",
      `  rmtWrite(${M("DIN")}, ${n}_symbols, k, RMT_WAIT_FOR_EVER);`,
      "  delayMicroseconds(80);",
      "}",
      "",
    ]);
  } else {
    b.helper("ws2812-dwt", [
      "// Tiras WS2812B en STM32duino: el contador de ciclos DWT mide 0,4/0,8 µs en alto y 1,25 µs por bit.",
      "static void ws2812_send(uint32_t pin, const uint8_t *data, size_t n) {",
      "  GPIO_TypeDef *port = get_GPIO_Port(STM_PORT(digitalPinToPinName(pin)));",
      "  const uint32_t mask = STM_LL_GPIO_PIN(digitalPinToPinName(pin));",
      "  const uint32_t c = SystemCoreClock / 1000000;",
      "  const uint32_t t0h = c * 400 / 1000, t1h = c * 800 / 1000, bit = c * 1250 / 1000;",
      "  noInterrupts();",
      "  uint32_t start = DWT->CYCCNT;",
      "  for (size_t i = 0; i < n; i++)",
      "    for (uint8_t m = 0x80; m; m >>= 1) {",
      "      while ((int32_t)(DWT->CYCCNT - start) < 0) {",
      "      }",
      "      port->BSRR = mask;",
      "      const uint32_t end = start + ((data[i] & m) ? t1h : t0h);",
      "      while ((int32_t)(DWT->CYCCNT - end) < 0) {",
      "      }",
      "      port->BRR = mask;",
      "      start += bit;",
      "    }",
      "  interrupts();",
      "  delayMicroseconds(80);",
      "}",
      "",
    ]);
    b.helper(`ws2812-${n}`, [`static void ${n}_show(void) { ws2812_send(${M("DIN")}, ${n}_grb, sizeof ${n}_grb); }`, ""]);
  }
  b.setup.push(`  pinMode(${M("DIN")}, OUTPUT);   // ${p.title}: fuente de 5 V propia, condensador y resistencia en el dato`, `  digitalWrite(${M("DIN")}, LOW);`);
  if (core === "esp32") b.setup.push(`  rmtInit(${M("DIN")}, RMT_TX_MODE, RMT_MEM_NUM_BLOCKS_1, 10000000);`);
  if (core === "stm32")
    b.setup.push("  CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;   // el contador de ciclos", "  DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;");
  b.loop.push(
    `  {   // ${p.title}: un punto ámbar que avanza, el resto azul tenue (poca corriente)`,
    `    for (uint8_t i = 0; i < ${STRIP_LEDS}; i++) {`,
    `      const bool dot = i == seq % ${STRIP_LEDS};`,
    `      ${n}_grb[i * 3] = dot ? 10 : 0;`,
    `      ${n}_grb[i * 3 + 1] = dot ? 40 : 0;`,
    `      ${n}_grb[i * 3 + 2] = dot ? 0 : 4;`,
    "    }",
    `    ${n}_show();`,
    "  }",
  );
}

/** Python on the Pi (gpiozero). */
export function pythonParts(parts: readonly PartPlan[]): PartCode {
  const b = new Builder();
  for (const p of parts) {
    const model = p.model;
    if (!model || !wired(p, model, b)) continue;
    const M = (s: string) => `${up(p.name)}_${up(s)}`;
    const n = p.name;
    switch (model) {
      case "servo":
        b.imports.add("AngularServo");
        b.setup.push(`    ${n} = AngularServo(${M("SIGNAL")}, min_angle=0, max_angle=180, min_pulse_width=0.001, max_pulse_width=0.002)  # ${p.title}`);
        b.loop.push(`        ${n}.angle = (seq % 5) * 45`, `        print("${n}:", ${n}.angle, "grados")`);
        break;
      case "servo-continuous":
        b.imports.add("Servo");
        b.setup.push(`    ${n} = Servo(${M("SIGNAL")}, initial_value=0, min_pulse_width=0.001, max_pulse_width=0.002)  # ${p.title}: 0 es quieto`);
        b.loop.push(`        ${n}.value = (0, -0.4, 0, 0.4)[seq % 4]`, `        print("${n}:", ("quieto", "a un lado", "quieto", "al otro")[seq % 4])`);
        break;
      case "stepper":
        b.imports.add("DigitalOutputDevice");
        b.helper("stepper", [
          "STEPPER_SEQ = [0x1, 0x3, 0x2, 0x6, 0x4, 0xC, 0x8, 0x9]",
          "",
          "",
          "def stepper_turn(coils, phase, half_steps):",
          '    """Medios pasos de un 28BYJ-48 (una vuelta real son 4076); devuelve la fase en la que queda."""',
          "    for _ in range(abs(half_steps)):",
          "        phase = (phase + (1 if half_steps > 0 else 7)) % 8",
          "        for i, coil in enumerate(coils):",
          "            coil.value = (STEPPER_SEQ[phase] >> i) & 1",
          "        time.sleep(0.002)",
          "    for coil in coils:",
          "        coil.off()",
          "    return phase",
          "",
          "",
        ]);
        b.setup.push(
          `    ${n}_coils = [DigitalOutputDevice(p) for p in (${["IN1", "IN2", "IN3", "IN4"].map(M).join(", ")})]  # ${p.title}`,
          `    ${n}_phase = 0`,
        );
        b.loop.push(`        ${n}_phase = stepper_turn(${n}_coils, ${n}_phase, ${EIGHTH} if seq % 2 == 0 else -${EIGHTH})`, `        print("${n}:", "adelante" if seq % 2 == 0 else "atras")`);
        b.notes.push(`${p.title} (${n}): la Pi del navegador no simula el giro; este código corre en la Pi real.`);
        break;
      case "dc-motor":
        b.imports.add("DigitalOutputDevice").add("PWMOutputDevice");
        b.setup.push(
          `    ${n}_in1 = DigitalOutputDevice(${M("AIN1")})  # ${p.title}: sentido`,
          `    ${n}_in2 = DigitalOutputDevice(${M("AIN2")})`,
          `    ${n}_pwm = PWMOutputDevice(${M("PWMA")}, frequency=1000)  # velocidad`,
          `    ${n}_stby = DigitalOutputDevice(${M("STBY")}, initial_value=True)  # despierta el TB6612FNG`,
        );
        b.loop.push(
          `        ${n}_in1.value = seq % 2 == 0`,
          `        ${n}_in2.value = seq % 2 == 1`,
          `        ${n}_pwm.value = 0.7`,
          `        print("${n}:", "adelante" if seq % 2 == 0 else "atras")`,
        );
        break;
      case "buzzer-passive":
        b.imports.add("TonalBuzzer");
        b.setup.push(`    ${n} = TonalBuzzer(${M("IN")}, octaves=2)  # ${p.title}`);
        b.loop.push(`        ${n}.play(Tone(frequency=440 + (seq % 4) * 110))`, `        print("${n}:", 440 + (seq % 4) * 110, "Hz")`);
        break;
      case "hc-sr04":
        b.imports.add("DistanceSensor");
        b.setup.push(`    ${n} = DistanceSensor(echo=${M("ECHO")}, trigger=${M("TRIG")}, max_distance=4)  # ${p.title}: ECHO por un divisor`);
        b.loop.push(`        print("${n}: %.0f cm" % (${n}.distance * 100))`);
        b.notes.push(`${p.title} (${n}): la Pi del navegador no simula el eco; este código corre en la Pi real.`);
        break;
      case "keypad":
        b.imports.add("DigitalOutputDevice").add("DigitalInputDevice");
        b.setup.push(
          `    ${n}_rows = [DigitalOutputDevice(p, initial_value=True) for p in (${["R1", "R2", "R3", "R4"].map(M).join(", ")})]  # ${p.title}`,
          `    ${n}_cols = [DigitalInputDevice(p, pull_up=True) for p in (${["C1", "C2", "C3", "C4"].map(M).join(", ")})]`,
        );
        b.helper("keypad", [
          'KEYPAD_KEYS = ["123A", "456B", "789C", "*0#D"]',
          "",
          "",
          "def keypad_scan(rows, cols):",
          '    """Una fila en bajo a la vez; la columna que lee 0 dice la tecla."""',
          "    for r, row in enumerate(rows):",
          "        row.off()",
          "        for c, col in enumerate(cols):",
          "            if col.value == 0:",
          "                row.on()",
          "                return KEYPAD_KEYS[r][c]",
          "        row.on()",
          "    return None",
          "",
          "",
        ]);
        b.loop.push(`        tecla = keypad_scan(${n}_rows, ${n}_cols)`, "        if tecla:", `            print("${n}: tecla", tecla)`);
        b.notes.push(`${p.title} (${n}): la Pi del navegador no simula el barrido del teclado; este código corre en la Pi real.`);
        break;
      case "ws2812":
        b.notes.push(`${p.title} (${n}): la Pi 5 no maneja una WS2812 desde Python sin un driver del kernel; usa un microcontrolador del proyecto para la tira.`);
        break;
    }
  }
  return b.done();
}

/** ESP-IDF (C) on the ESP32-S3: GPIO, busy waits in µs and the LEDC (timers 2 and 3, channels 6 and 7). */
export function espIdfParts(parts: readonly PartPlan[]): PartCode {
  const b = new Builder();
  let pwmChannel = 7;
  for (const p of parts) {
    const model = p.model;
    if (!model || !wired(p, model, b)) continue;
    const M = (s: string) => `${up(p.name)}_${up(s)}`;
    const n = p.name;
    const out = (s: string, comment: string) => [`    gpio_reset_pin(${M(s)});   /* ${comment} */`, `    gpio_set_direction(${M(s)}, GPIO_MODE_OUTPUT);`];
    switch (model) {
      case "servo":
        b.imports.add("esp_rom_sys.h");
        b.helper("servo", SERVO_IDF);
        b.setup.push(...out("SIGNAL", `${p.title}: su propia fuente de 5 V, GND común`));
        b.loop.push(`        {   /* ${p.title}: 0, 45, 90, 135 y 180 grados */`, "            const uint32_t deg = (seq % 5u) * 45u;", `            servo_hold(${M("SIGNAL")}, 1000u + deg * 1000u / 180u, 400);`, `            say("${n}: %lu grados\\n", (unsigned long)deg);`, "        }");
        break;
      case "servo-continuous":
        b.imports.add("esp_rom_sys.h");
        b.helper("servo", SERVO_IDF);
        b.setup.push(...out("SIGNAL", `${p.title}: su propia fuente de 5 V, GND común`));
        b.loop.push(
          `        {   /* ${p.title}: quieto, a un lado, quieto, al otro */`,
          `            static const uint32_t pulses[4] = ${SPIN_US};`,
          `            servo_hold(${M("SIGNAL")}, pulses[seq % 4u], 400);`,
          `            say("${n}: pulso de %lu us\\n", (unsigned long)pulses[seq % 4u]);`,
          "        }",
        );
        break;
      case "stepper":
        b.imports.add("esp_rom_sys.h");
        b.helper("stepper", [
          "/* Paso a paso 28BYJ-48 con ULN2003: medios pasos, unos 830 por segundo. Una vuelta real son 4076. */",
          "static void stepper_turn(const int pins[4], uint8_t *phase, int half_steps) {",
          `    static const uint8_t seq8[8] = ${HALF_STEPS};`,
          "    for (int i = half_steps > 0 ? half_steps : -half_steps; i > 0; i--) {",
          "        *phase = (*phase + (half_steps > 0 ? 1 : 7)) % 8;",
          "        for (int c = 0; c < 4; c++) gpio_set_level(pins[c], (seq8[*phase] >> c) & 1);",
          "        esp_rom_delay_us(1200);",
          "    }",
          "    for (int c = 0; c < 4; c++) gpio_set_level(pins[c], 0);   /* quieto y sin corriente */",
          "}",
          "",
        ]);
        b.globals.push(`static const int ${n}_in[4] = {${["IN1", "IN2", "IN3", "IN4"].map(M).join(", ")}};`, `static uint8_t ${n}_phase = 0;`);
        for (const s of ["IN1", "IN2", "IN3", "IN4"]) b.setup.push(...out(s, `${p.title}: ${s}`));
        b.loop.push(
          `        stepper_turn(${n}_in, &${n}_phase, (seq & 1u) == 0 ? ${EIGHTH} : -${EIGHTH});   /* ${p.title}: un octavo de vuelta y vuelta */`,
          `        say("${n}: %s\\n", (seq & 1u) == 0 ? "adelante" : "atras");`,
        );
        break;
      case "dc-motor": {
        const ch = pwmChannel--;
        b.imports.add("driver/ledc.h");
        b.setup.push(...out("AIN1", `${p.title}: sentido`), ...out("AIN2", "sentido"), ...out("STBY", "STBY en alto despierta el TB6612FNG"), `    gpio_set_level(${M("STBY")}, 1);`,
          `    {   /* PWMA: LEDC a 20 kHz, 8 bits (timer 3, canal ${ch}) */`,
          "        const ledc_timer_config_t t = {.speed_mode = LEDC_LOW_SPEED_MODE, .duty_resolution = LEDC_TIMER_8_BIT, .timer_num = LEDC_TIMER_3, .freq_hz = 20000, .clk_cfg = LEDC_AUTO_CLK};",
          "        ledc_timer_config(&t);",
          `        const ledc_channel_config_t c = {.gpio_num = ${M("PWMA")}, .speed_mode = LEDC_LOW_SPEED_MODE, .channel = LEDC_CHANNEL_${ch}, .timer_sel = LEDC_TIMER_3, .duty = 0};`,
          "        ledc_channel_config(&c);",
          "    }",
        );
        b.loop.push(
          `        gpio_set_level(${M("AIN1")}, (seq & 1u) == 0);   /* ${p.title}: adelante y atrás a 70 % */`,
          `        gpio_set_level(${M("AIN2")}, (seq & 1u) == 1);`,
          `        ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${ch}, 180);`,
          `        ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${ch});`,
          `        say("${n}: %s\\n", (seq & 1u) == 0 ? "adelante" : "atras");`,
        );
        break;
      }
      case "buzzer-passive": {
        const ch = pwmChannel--;
        b.imports.add("driver/ledc.h");
        b.setup.push(
          `    {   /* ${p.title}: LEDC con duty al 50 %, la frecuencia es la nota (timer 2, canal ${ch}) */`,
          "        const ledc_timer_config_t t = {.speed_mode = LEDC_LOW_SPEED_MODE, .duty_resolution = LEDC_TIMER_10_BIT, .timer_num = LEDC_TIMER_2, .freq_hz = 440, .clk_cfg = LEDC_AUTO_CLK};",
          "        ledc_timer_config(&t);",
          `        const ledc_channel_config_t c = {.gpio_num = ${M("IN")}, .speed_mode = LEDC_LOW_SPEED_MODE, .channel = LEDC_CHANNEL_${ch}, .timer_sel = LEDC_TIMER_2, .duty = 0};`,
          "        ledc_channel_config(&c);",
          "    }",
        );
        b.loop.push(
          "        ledc_set_freq(LEDC_LOW_SPEED_MODE, LEDC_TIMER_2, 440u + (seq % 4u) * 110u);",
          `        ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${ch}, 512);   /* ${p.title} */`,
          `        ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${ch});`,
          "        vTaskDelay(pdMS_TO_TICKS(200));",
          `        ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${ch}, 0);`,
          `        ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${ch});`,
        );
        break;
      }
      case "hc-sr04":
        b.imports.add("esp_rom_sys.h").add("esp_timer.h");
        b.helper("hc-sr04", [
          "/* HC-SR04: 10 µs en TRIG; ECHO en alto lo que tarda el eco (58 µs por cm). -1 sin eco en 30 ms. */",
          "static long hcsr04_cm(int trig, int echo) {",
          "    gpio_set_level(trig, 1);",
          "    esp_rom_delay_us(10);",
          "    gpio_set_level(trig, 0);",
          "    int64_t t0 = esp_timer_get_time();",
          "    while (!gpio_get_level(echo))",
          "        if (esp_timer_get_time() - t0 > 30000) return -1;",
          "    const int64_t rise = esp_timer_get_time();",
          "    while (gpio_get_level(echo))",
          "        if (esp_timer_get_time() - rise > 30000) return -1;",
          "    return (long)((esp_timer_get_time() - rise + 29) / 58);",
          "}",
          "",
        ]);
        b.setup.push(...out("TRIG", p.title), `    gpio_reset_pin(${M("ECHO")});   /* ECHO es de 5 V: por un divisor (1 kΩ / 2 kΩ) */`, `    gpio_set_direction(${M("ECHO")}, GPIO_MODE_INPUT);`);
        b.loop.push(`        say("${n}: %ld cm\\n", hcsr04_cm(${M("TRIG")}, ${M("ECHO")}));`);
        break;
      case "keypad":
        b.imports.add("esp_rom_sys.h");
        b.helper("keypad", [
          "/* Teclado 4×4: una fila en bajo a la vez; la columna que lee 0 (pull-up) dice la tecla. */",
          'static const char KEYPAD_KEYS[4][5] = {"123A", "456B", "789C", "*0#D"};',
          "static char keypad_scan(const int rows[4], const int cols[4]) {",
          "    for (int r = 0; r < 4; r++) {",
          "        gpio_set_level(rows[r], 0);",
          "        esp_rom_delay_us(5);",
          "        for (int c = 0; c < 4; c++)",
          "            if (!gpio_get_level(cols[c])) {",
          "                gpio_set_level(rows[r], 1);",
          "                return KEYPAD_KEYS[r][c];",
          "            }",
          "        gpio_set_level(rows[r], 1);",
          "    }",
          "    return 0;",
          "}",
          "",
        ]);
        b.globals.push(`static const int ${n}_rows[4] = {${["R1", "R2", "R3", "R4"].map(M).join(", ")}};`, `static const int ${n}_cols[4] = {${["C1", "C2", "C3", "C4"].map(M).join(", ")}};`);
        b.setup.push(
          `    for (int i = 0; i < 4; i++) {   /* ${p.title} */`,
          `        gpio_reset_pin(${n}_rows[i]);`,
          `        gpio_set_direction(${n}_rows[i], GPIO_MODE_OUTPUT);`,
          `        gpio_set_level(${n}_rows[i], 1);`,
          `        gpio_reset_pin(${n}_cols[i]);`,
          `        gpio_set_direction(${n}_cols[i], GPIO_MODE_INPUT);`,
          `        gpio_set_pull_mode(${n}_cols[i], GPIO_PULLUP_ONLY);`,
          "    }",
        );
        b.loop.push(`        {   /* ${p.title} */`, `            const char k = keypad_scan(${n}_rows, ${n}_cols);`, `            if (k) say("${n}: tecla %c\\n", k);`, "        }");
        break;
      case "ws2812":
        b.notes.push(`${p.title} (${n}): en ESP-IDF la tira se maneja con el componente led_strip de Espressif (sobre el RMT); el generador deja su pin en board_pins.h. El ejemplo de Arduino-ESP32 de la pieza muestra el RMT a mano.`);
        break;
    }
  }
  if (pwmChannel < 6) b.notes.push("Más de dos piezas con LEDC propio: revisa que sus canales (7 y 6) no choquen con los PWM del proyecto.");
  return b.done();
}

const PIN_T = "typedef struct { GPIO_TypeDef *port; uint16_t pin; } pin_t;   /* un pin: su puerto y su máscara */";

/** STM32 HAL on the NUCLEO: GPIO through `gpio` (the writer's HAL_GPIO_Init), µs from the DWT. */
export function stm32Parts(parts: readonly PartPlan[], gpio: (r: PinRef, mode: string, pull: string, comment: string) => string[]): PartCode {
  const b = new Builder();
  const P = (p: PartPlan, s: string) => `${up(p.name)}_${up(s)}_PORT, ${up(p.name)}_${up(s)}_PIN`;
  const dwt = () => {
    b.helper("dwt", [
      "/* Esperas en µs con el contador de ciclos (DWT->CYCCNT, 170 por µs a 170 MHz). */",
      "static void dwt_start(void) {",
      "    CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;",
      "    DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;",
      "}",
      "static uint32_t us_now(void) { return DWT->CYCCNT / (SystemCoreClock / 1000000u); }",
      "static void delay_us(uint32_t us) {",
      "    const uint32_t start = DWT->CYCCNT, n = us * (SystemCoreClock / 1000000u);",
      "    while (DWT->CYCCNT - start < n) {",
      "    }",
      "}",
      "",
    ]);
    if (!b.setup.includes("    dwt_start();")) b.setup.unshift("    dwt_start();");
  };
  for (const p of parts) {
    const model = p.model;
    if (!model || !wired(p, model, b)) continue;
    const n = p.name;
    const ref = (s: string) => p.pins[s] as PinRef;
    const out = (s: string, comment: string) => gpio(ref(s), "GPIO_MODE_OUTPUT_PP", "GPIO_NOPULL", comment);
    switch (model) {
      case "servo":
        dwt();
        b.helper("servo", SERVO_STM32);
        b.setup.push(...out("SIGNAL", `${p.title}: su propia fuente de 5 V, GND común`));
        b.loop.push(`        {   /* ${p.title}: 0, 45, 90, 135 y 180 grados */`, "            const uint32_t deg = (seq % 5u) * 45u;", `            servo_hold(${P(p, "SIGNAL")}, 1000u + deg * 1000u / 180u, 400);`, `            say("${n}: %lu grados\\r\\n", (unsigned long)deg);`, "        }");
        break;
      case "servo-continuous":
        dwt();
        b.helper("servo", SERVO_STM32);
        b.setup.push(...out("SIGNAL", `${p.title}: su propia fuente de 5 V, GND común`));
        b.loop.push(
          `        {   /* ${p.title}: quieto, a un lado, quieto, al otro */`,
          `            static const uint32_t pulses[4] = ${SPIN_US};`,
          `            servo_hold(${P(p, "SIGNAL")}, pulses[seq % 4u], 400);`,
          `            say("${n}: pulso de %lu us\\r\\n", (unsigned long)pulses[seq % 4u]);`,
          "        }",
        );
        break;
      case "stepper":
        dwt();
        b.helper("stepper", [
          "/* Paso a paso 28BYJ-48 con ULN2003: medios pasos, unos 830 por segundo. Una vuelta real son 4076. */",
          "static void stepper_turn(const pin_t pins[4], uint8_t *phase, int half_steps) {",
          `    static const uint8_t seq8[8] = ${HALF_STEPS};`,
          "    for (int i = half_steps > 0 ? half_steps : -half_steps; i > 0; i--) {",
          "        *phase = (*phase + (half_steps > 0 ? 1 : 7)) % 8;",
          "        for (int c = 0; c < 4; c++) HAL_GPIO_WritePin(pins[c].port, pins[c].pin, ((seq8[*phase] >> c) & 1) ? GPIO_PIN_SET : GPIO_PIN_RESET);",
          "        delay_us(1200);",
          "    }",
          "    for (int c = 0; c < 4; c++) HAL_GPIO_WritePin(pins[c].port, pins[c].pin, GPIO_PIN_RESET);   /* quieto y sin corriente */",
          "}",
          "",
        ]);
        if (!b.globals.includes(PIN_T)) b.globals.unshift(PIN_T);
        b.globals.push(`static const pin_t ${n}_in[4] = {${["IN1", "IN2", "IN3", "IN4"].map((s) => `{${P(p, s)}}`).join(", ")}};`, `static uint8_t ${n}_phase = 0;`);
        for (const s of ["IN1", "IN2", "IN3", "IN4"]) b.setup.push(...out(s, `${p.title}: ${s}`));
        b.loop.push(
          `        stepper_turn(${n}_in, &${n}_phase, (seq & 1u) == 0 ? ${EIGHTH} : -${EIGHTH});   /* ${p.title}: un octavo de vuelta y vuelta */`,
          `        say("${n}: %s\\r\\n", (seq & 1u) == 0 ? "adelante" : "atras");`,
        );
        break;
      case "dc-motor": {
        const pa6 = ref("PWMA").id === "PA6";
        b.setup.push(...out("AIN1", `${p.title}: sentido`), ...out("AIN2", "sentido"), ...out("STBY", "STBY en alto despierta el TB6612FNG"), `    HAL_GPIO_WritePin(${P(p, "STBY")}, GPIO_PIN_SET);`);
        if (pa6) b.setup.push("    HAL_TIM_PWM_Start(&htim3, TIM_CHANNEL_1);   /* PWMA en PA6: TIM3 CH1 a 1 kHz */");
        else {
          b.setup.push(...out("PWMA", "PWMA sin timer en la plantilla: a todo o nada"));
          b.notes.push(`${n}.PWMA: la plantilla saca PWM solo por PA6 (TIM3 CH1); en ${ref("PWMA").label} el motor va a todo o nada.`);
        }
        b.loop.push(
          `        HAL_GPIO_WritePin(${P(p, "AIN1")}, (seq & 1u) == 0 ? GPIO_PIN_SET : GPIO_PIN_RESET);   /* ${p.title}: adelante y atrás */`,
          `        HAL_GPIO_WritePin(${P(p, "AIN2")}, (seq & 1u) == 1 ? GPIO_PIN_SET : GPIO_PIN_RESET);`,
          pa6 ? "        __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_1, 700);   /* 70 % */" : `        HAL_GPIO_WritePin(${P(p, "PWMA")}, GPIO_PIN_SET);`,
          `        say("${n}: %s\\r\\n", (seq & 1u) == 0 ? "adelante" : "atras");`,
        );
        break;
      }
      case "buzzer-passive":
        dwt();
        b.setup.push(...out("IN", p.title));
        b.loop.push(
          `        {   /* ${p.title}: 200 ms de onda cuadrada, la nota cambia en cada vuelta */`,
          "            const uint32_t hz = 440u + (seq % 4u) * 110u, half = 500000u / hz;",
          "            for (uint32_t t = 0; t < 200000u; t += 2 * half) {",
          `                HAL_GPIO_WritePin(${P(p, "IN")}, GPIO_PIN_SET);`,
          "                delay_us(half);",
          `                HAL_GPIO_WritePin(${P(p, "IN")}, GPIO_PIN_RESET);`,
          "                delay_us(half);",
          "            }",
          `            say("${n}: %lu Hz\\r\\n", (unsigned long)hz);`,
          "        }",
        );
        break;
      case "hc-sr04":
        dwt();
        b.helper("hc-sr04", [
          "/* HC-SR04: 10 µs en TRIG; ECHO en alto lo que tarda el eco (58 µs por cm). -1 sin eco en 30 ms. */",
          "static long hcsr04_cm(GPIO_TypeDef *tp, uint16_t tpin, GPIO_TypeDef *ep, uint16_t epin) {",
          "    HAL_GPIO_WritePin(tp, tpin, GPIO_PIN_SET);",
          "    delay_us(10);",
          "    HAL_GPIO_WritePin(tp, tpin, GPIO_PIN_RESET);",
          "    const uint32_t t0 = us_now();",
          "    while (HAL_GPIO_ReadPin(ep, epin) == GPIO_PIN_RESET)",
          "        if (us_now() - t0 > 30000u) return -1;",
          "    const uint32_t rise = us_now();",
          "    while (HAL_GPIO_ReadPin(ep, epin) == GPIO_PIN_SET)",
          "        if (us_now() - rise > 30000u) return -1;",
          "    return (long)((us_now() - rise + 29u) / 58u);",
          "}",
          "",
        ]);
        b.setup.push(...out("TRIG", p.title), ...gpio(ref("ECHO"), "GPIO_MODE_INPUT", "GPIO_NOPULL", "ECHO es de 5 V: por un divisor (1 kΩ / 2 kΩ)"));
        b.loop.push(`        say("${n}: %ld cm\\r\\n", hcsr04_cm(${P(p, "TRIG")}, ${P(p, "ECHO")}));`);
        break;
      case "keypad":
        dwt();
        b.helper("keypad", [
          "/* Teclado 4×4: una fila en bajo a la vez; la columna que lee 0 (pull-up) dice la tecla. */",
          'static const char KEYPAD_KEYS[4][5] = {"123A", "456B", "789C", "*0#D"};',
          "static char keypad_scan(const pin_t rows[4], const pin_t cols[4]) {",
          "    for (int r = 0; r < 4; r++) {",
          "        HAL_GPIO_WritePin(rows[r].port, rows[r].pin, GPIO_PIN_RESET);",
          "        delay_us(5);",
          "        for (int c = 0; c < 4; c++)",
          "            if (HAL_GPIO_ReadPin(cols[c].port, cols[c].pin) == GPIO_PIN_RESET) {",
          "                HAL_GPIO_WritePin(rows[r].port, rows[r].pin, GPIO_PIN_SET);",
          "                return KEYPAD_KEYS[r][c];",
          "            }",
          "        HAL_GPIO_WritePin(rows[r].port, rows[r].pin, GPIO_PIN_SET);",
          "    }",
          "    return 0;",
          "}",
          "",
        ]);
        // The type goes before the arrays (globals come before the helpers).
        if (!b.globals.includes(PIN_T)) b.globals.unshift(PIN_T);
        b.globals.push(
          `static const pin_t ${n}_rows[4] = {${["R1", "R2", "R3", "R4"].map((s) => `{${P(p, s)}}`).join(", ")}};`,
          `static const pin_t ${n}_cols[4] = {${["C1", "C2", "C3", "C4"].map((s) => `{${P(p, s)}}`).join(", ")}};`,
        );
        for (const s of ["R1", "R2", "R3", "R4"]) b.setup.push(...out(s, `${p.title}: fila ${s}`), `    HAL_GPIO_WritePin(${P(p, s)}, GPIO_PIN_SET);`);
        for (const s of ["C1", "C2", "C3", "C4"]) b.setup.push(...gpio(ref(s), "GPIO_MODE_INPUT", "GPIO_PULLUP", `${p.title}: columna ${s}, pull-up`));
        b.loop.push(`        {   /* ${p.title} */`, `            const char k = keypad_scan(${n}_rows, ${n}_cols);`, `            if (k) say("${n}: tecla %c\\r\\n", k);`, "        }");
        break;
      case "ws2812":
        dwt();
        b.helper("ws2812", [
          "/* Tira WS2812B: el DWT mide 0,4/0,8 µs en alto y 1,25 µs por bit, sin interrupciones. */",
          "static void ws2812_send(GPIO_TypeDef *port, uint16_t pin, const uint8_t *data, size_t n) {",
          "    const uint32_t c = SystemCoreClock / 1000000u;",
          "    const uint32_t t0h = c * 400u / 1000u, t1h = c * 800u / 1000u, bit = c * 1250u / 1000u;",
          "    __disable_irq();",
          "    uint32_t start = DWT->CYCCNT;",
          "    for (size_t i = 0; i < n; i++)",
          "        for (uint8_t m = 0x80; m; m >>= 1) {",
          "            while ((int32_t)(DWT->CYCCNT - start) < 0) {",
          "            }",
          "            port->BSRR = pin;",
          "            const uint32_t end = start + ((data[i] & m) ? t1h : t0h);",
          "            while ((int32_t)(DWT->CYCCNT - end) < 0) {",
          "            }",
          "            port->BRR = pin;",
          "            start += bit;",
          "        }",
          "    __enable_irq();",
          "    delay_us(80);",
          "}",
          "",
        ]);
        b.globals.push(`static uint8_t ${n}_grb[${STRIP_LEDS} * 3];   /* ${p.title}: verde, rojo, azul por LED */`);
        b.setup.push(...gpio(ref("DIN"), "GPIO_MODE_OUTPUT_PP", "GPIO_NOPULL", `${p.title}: fuente de 5 V propia; el dato de 3,3 V queda al límite`));
        b.loop.push(
          `        for (int i = 0; i < ${STRIP_LEDS}; i++) {   /* ${p.title}: un punto ámbar que avanza */`,
          `            const int dot = i == (int)(seq % ${STRIP_LEDS}u);`,
          `            ${n}_grb[i * 3] = dot ? 10 : 0;`,
          `            ${n}_grb[i * 3 + 1] = dot ? 40 : 0;`,
          `            ${n}_grb[i * 3 + 2] = dot ? 0 : 4;`,
          "        }",
          `        ws2812_send(${P(p, "DIN")}, ${n}_grb, sizeof ${n}_grb);`,
        );
        break;
    }
  }
  return b.done();
}
