// Servo de rotación continua en la NUCLEO-G474RE con STM32duino: un HardwareTimer genera el cuadro de 20 ms en D9
// (PC7) y el pulso se fija en microsegundos. 1500 µs es quieto; el pulso manda la velocidad.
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

void servoPulse(uint32_t us) {
  timer->setCaptureCompare(channel, us, MICROSEC_COMPARE_FORMAT);
}

void setup() {
  Serial.begin(115200);
  servoBegin();
  Serial.println("servo continuo: quieto, a un lado, al otro");
}

void loop() {
  // 1500 µs: quieto. Por debajo gira hacia un lado, por encima hacia el otro; más lejos, más rápido.
  const int pulses[] = {1500, 1300, 1000, 1500, 1700, 2000};
  for (int us : pulses) {
    servoPulse(us);
    Serial.print("pulso: ");
    Serial.println(us);
    delay(900);
  }
}
