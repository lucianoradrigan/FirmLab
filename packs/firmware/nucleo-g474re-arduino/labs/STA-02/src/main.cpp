// STA-02: UNO-03 (PWM) y UNO-05 (ADC) juntos en la NUCLEO-G474RE con STM32duino. Un
// potenciómetro en A0 (PA0, ADC1_IN1) fija el ciclo útil de un PWM de 1 kHz en PA6 (D12),
// TIM3 canal 1: el mismo pin y el mismo timer que el lab HAL ST-21.
//
// Lo que cambia frente al Uno:
//   - ADC de 12 bits a 3,3 V (0..4095). El potenciómetro va entre 3V3 y GND, nunca a 5 V:
//     los pines analógicos de la STM32 no toleran 5 V.
//   - analogWrite() existe, pero elige el timer según el pin y fija 1 kHz y 8 bits. Aquí se usa
//     HardwareTimer para decir qué timer y qué canal, como en CubeMX.
#include <Arduino.h>

const uint32_t POT = PA0;
const uint32_t PWM_PIN = PA6;
static HardwareTimer pwm(TIM3);

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  pwm.setPWM(1, PWM_PIN, 1000, 0);  // canal 1, 1 kHz, 0 %
  Serial.println("STA-02: ADC en A0 (PA0), PWM TIM3_CH1 en PA6");
}

void loop() {
  const uint32_t raw = analogRead(POT);              // 0..4095
  const uint32_t mv = raw * 3300 / 4095;             // referencia 3,3 V (VDDA de la NUCLEO)
  const uint32_t percent = raw * 100 / 4095;
  pwm.setCaptureCompare(1, percent, PERCENT_COMPARE_FORMAT);
  Serial.print("adc=");
  Serial.print(raw);
  Serial.print("  ");
  Serial.print(mv);
  Serial.print(" mV  duty=");
  Serial.print(percent);
  Serial.println(" %");
  delay(200);
}
