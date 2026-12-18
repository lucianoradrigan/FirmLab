// Servo en la NUCLEO-G474RE con STM32duino: un HardwareTimer genera el cuadro de 20 ms en D9
// (PC7) y el pulso se fija en microsegundos. 1000 µs = 0°, 1500 µs = 90°, 2000 µs = 180°.
// El servo va con su propia fuente de 5 V; su señal acepta el alto de 3,3 V. GND común.
#include <Arduino.h>

const uint32_t SERVO_PIN = D9;
HardwareTimer *timer;
uint32_t channel;

void servoBegin() {
  // El timer y el canal que llegan a ese pin, según el mapa de pines de la placa.
  const PinName pin = digitalPinToPinName(SERVO_PIN);
  TIM_TypeDef *instance = (TIM_TypeDef *)pinmap_peripheral(pin, PinMap_PWM);
  channel = STM_PIN_CHANNEL(pinmap_function(pin, PinMap_PWM));
  timer = new HardwareTimer(instance);
  timer->setMode(channel, TIMER_OUTPUT_COMPARE_PWM1, pin);
  timer->setOverflow(20000, MICROSEC_FORMAT);           // 20 ms: 50 Hz
  timer->setCaptureCompare(channel, 1500, MICROSEC_COMPARE_FORMAT);
  timer->resume();
}

void servoAngle(uint32_t deg) {
  timer->setCaptureCompare(channel, map(deg, 0, 180, 1000, 2000), MICROSEC_COMPARE_FORMAT);
}

void setup() {
  Serial.begin(115200);
  servoBegin();
  Serial.println("servo: barrido de 0 a 180 grados");
}

void loop() {
  for (int deg = 0; deg <= 180; deg += 30) {
    servoAngle(deg);
    Serial.print("angulo: ");
    Serial.println(deg);
    delay(500);
  }
}
