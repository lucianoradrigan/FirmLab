// SLEEP-WDT: the avr8js sleep and power-meter test (Etapa 18.9), not a lab. Awake 100 ms with
// the MPU-6050 measuring, then the MPU-6050 to sleep and 100 ms in idle (Timer0 wakes the CPU each
// millisecond), then power-down woken three times by the watchdog interrupt (~1 s each). In
// power-down Timer0 stops, so millis() barely moves across the three seconds.
// Registers: ATmega328P datasheet 10.11.1 (SMCR), 11.9.2 (WDTCSR); MPU-6050 0x6B PWR_MGMT_1.
#include <Arduino.h>
#include <Wire.h>
#include <avr/interrupt.h>
#include <avr/sleep.h>
#include <avr/wdt.h>

volatile uint8_t wakes = 0;
ISR(WDT_vect) { wakes++; }

static void mpu(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(0x68);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  mpu(0x6B, 0x00);  // awake
  delay(100);
  mpu(0x6B, 0x40);  // asleep

  set_sleep_mode(SLEEP_MODE_IDLE);
  unsigned long t0 = millis();
  while (millis() - t0 < 100) sleep_mode();
  Serial.print("idle ");
  Serial.println(millis() - t0);
  Serial.flush();

  // The watchdog as an interrupt every ~1 s (WDP2 | WDP1), not a reset.
  cli();
  MCUSR = 0;
  WDTCSR = _BV(WDCE) | _BV(WDE);
  WDTCSR = _BV(WDIE) | _BV(WDP2) | _BV(WDP1);
  sei();
  set_sleep_mode(SLEEP_MODE_PWR_DOWN);
  unsigned long m0 = millis();
  while (wakes < 3) sleep_mode();
  wdt_disable();
  Serial.print("wakes ");
  Serial.print(wakes);
  Serial.print(" millis ");
  Serial.println(millis() - m0);
}

void loop() {}
