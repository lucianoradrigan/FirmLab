// OBJ-05: seguidor de luz. Dos LDR montadas sobre un servo, separadas por una pantallita, miran a
// los dos lados; el servo gira hacia la que ve más luz hasta que las dos ven lo mismo. Es un
// control proporcional: el giro es proporcional a la diferencia. FirmLab, Etapa 23: Uno,
// ESP32-S3 y NUCLEO-G474RE.
//
// Conexiones: Uno y NUCLEO: LDR izquierda A0, derecha A1, servo D9. ESP32-S3: LDR 1 y 2, servo 18.
//   Cada LDR de VCC de la placa a su entrada, con 10 kΩ a GND. El servo, con su propia fuente de
//   5 V y GND común.
#include <Arduino.h>

#if defined(ARDUINO_ARCH_ESP32)
const uint8_t LEFT = 1, RIGHT = 2, SERVO_PIN = 18;
#else
const uint8_t LEFT = A0, RIGHT = A1, SERVO_PIN = 9;
#endif

const int DEAD_BAND = 2;           // % de diferencia que se ignora: sin ella el servo tiembla
const int GAIN_DIV = 4;            // grados por cada GAIN_DIV % de diferencia (ganancia 1/4)
const int MAX_STEP = 6;            // el giro máximo por ciclo, en grados

// ---- El servo: un pulso de 1 a 2 ms cada 20 ms (50 Hz); el ancho dice el ángulo. ----
#if defined(ARDUINO_ARCH_AVR)
// Timer1 en modo PWM rápido con tope ICR1: 16 MHz / 8 = 2 MHz, 40 000 cuentas = 20 ms. Sale por
// OC1A, que es D9 (PB1): el hardware hace el pulso, el programa solo cambia OCR1A.
void servoBegin() {
  pinMode(SERVO_PIN, OUTPUT);
  TCCR1A = _BV(COM1A1) | _BV(WGM11);
  TCCR1B = _BV(WGM13) | _BV(WGM12) | _BV(CS11);
  ICR1 = 39999;
}
void servoAngle(int deg) { OCR1A = (uint16_t)map(deg, 0, 180, 1000, 2000) * 2; }
#elif defined(ARDUINO_ARCH_ESP32)
// LEDC a 50 Hz con 14 bits: 16 384 cuentas en 20 ms.
void servoBegin() { ledcAttach(SERVO_PIN, 50, 14); }
void servoAngle(int deg) { ledcWrite(SERVO_PIN, (uint32_t)map(deg, 0, 180, 1000, 2000) * 16384 / 20000); }
#elif defined(ARDUINO_ARCH_STM32)
// El timer y el canal que llegan al pin, según el mapa de pines de la placa (D9 = PC7, TIM3_CH2).
HardwareTimer *servoTimer;
uint32_t servoChannel;
void servoBegin() {
  const PinName pin = digitalPinToPinName(SERVO_PIN);
  servoTimer = new HardwareTimer((TIM_TypeDef *)pinmap_peripheral(pin, PinMap_PWM));
  servoChannel = STM_PIN_CHANNEL(pinmap_function(pin, PinMap_PWM));
  servoTimer->setMode(servoChannel, TIMER_OUTPUT_COMPARE_PWM1, pin);
  servoTimer->setOverflow(20000, MICROSEC_FORMAT);
  servoTimer->setCaptureCompare(servoChannel, 1500, MICROSEC_COMPARE_FORMAT);
  servoTimer->resume();
}
void servoAngle(int deg) { servoTimer->setCaptureCompare(servoChannel, map(deg, 0, 180, 1000, 2000), MICROSEC_COMPARE_FORMAT); }
#endif

int angle = 90;
bool centered = false;

int percent(uint8_t pin) {
  return (int)(analogRead(pin) * 100L / 1023);
}

void setup() {
  Serial.begin(115200);
#if defined(ARDUINO_ARCH_ESP32)
  analogReadResolution(10);
#endif
  servoBegin();
  servoAngle(angle);
  Serial.println(F("OBJ-05 seguidor: buscando la luz"));
}

void loop() {
  const int left = percent(LEFT), right = percent(RIGHT);
  const int error = left - right;   // positiva: hay más luz a la izquierda (ángulos mayores)
  if (abs(error) > DEAD_BAND) {
    const int step = constrain(error / GAIN_DIV, -MAX_STEP, MAX_STEP);
    angle = constrain(angle + (step == 0 ? (error > 0 ? 1 : -1) : step), 0, 180);
    servoAngle(angle);
    centered = false;
  } else if (!centered) {
    centered = true;
    Serial.print(F("luz centrada en "));
    Serial.print(angle);
    Serial.println(F(" grados"));
  }
  Serial.print(F("izq: "));
  Serial.print(left);
  Serial.print(F(" % der: "));
  Serial.print(right);
  Serial.print(F(" % angulo: "));
  Serial.println(angle);
  delay(100);
}
