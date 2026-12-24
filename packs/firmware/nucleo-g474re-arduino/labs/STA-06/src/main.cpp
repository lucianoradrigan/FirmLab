// STA-06: do not lose bytes (NUCLEO-G474RE with STM32duino). A sender at 9600 8N1 puts a byte in
// the receive register about every millisecond and waits for nobody. loop() has other work: WORK_MS in each
// turn. With polling, a byte not read in time is overwritten (overrun). With an interrupt and a
// circular buffer, the interrupt keeps each byte and loop() takes them out when it can.
//
// Here the 1 ms tick (SysTick) plays the sender, so the count is exact and nothing has to be wired. In your own
// program the receive interrupt of the UART (RXNE) does what HAL_SYSTICK_Callback() does here.
#include <Arduino.h>

const bool USE_BUFFER = false;        // false: polling; true: interrupt and circular buffer
const uint16_t SIZE = 64;             // places of the circular buffer
const unsigned long WORK_MS = 20;     // the other work of each loop()

volatile uint8_t reg;                 // the one-byte receive register
volatile bool full = false;
volatile uint8_t ring[SIZE];
volatile uint16_t head = 0, tail = 0; // the interrupt moves head; loop() moves tail
volatile uint32_t sent = 0, overrun = 0;
uint32_t got = 0;
unsigned long lastReport = 0;

// Called by the core from SysTick_Handler, once per millisecond, in interrupt context.
extern "C" void HAL_SYSTICK_Callback(void) {
  const uint8_t value = (uint8_t)sent++;
  if (USE_BUFFER) {
    const uint16_t next = (head + 1) % SIZE;
    if (next == tail) overrun++;      // no place left
    else {
      ring[head] = value;
      head = next;
    }
  } else {
    if (full) overrun++;              // nobody read the previous one
    reg = value;
    full = true;
  }
}

void readAll() {
  if (USE_BUFFER) {
    while (tail != head) {
      (void)ring[tail];
      tail = (tail + 1) % SIZE;
      got++;
    }
  } else if (full) {
    (void)reg;
    full = false;
    got++;
  }
}

void setup() {
  Serial.begin(115200);
  Serial.print("STA-06: ");
  if (USE_BUFFER) {
    Serial.print("interrupcion y bufer de ");
    Serial.println(SIZE);
  } else Serial.println("sondeo");
}

void loop() {
  readAll();
  delay(WORK_MS);
  if (millis() - lastReport >= 1000) {
    lastReport = millis();
    Serial.print("enviados ");
    Serial.print(sent);
    Serial.print(" leidos ");
    Serial.print(got);
    Serial.print(" overrun ");
    Serial.println(overrun);
  }
}
