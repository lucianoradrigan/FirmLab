// OBJ-02: radar de barrido. Un servo gira un HC-SR04 de 0 a 180 grados y de vuelta; en cada paso
// mide y manda «radar: <ángulo> <cm>», que la vista de radar dibuja como un punto. Al final de cada
// barrido dice cuál fue el objeto más cercano. FirmLab, Etapa 23: Uno, ESP32-S3 y NUCLEO-G474RE.
//
// Conexiones: Uno y NUCLEO: TRIG D12, ECHO D11, servo D9. ESP32-S3: TRIG 5, ECHO 6, servo 18.
// El ECHO de 5 V va por un divisor 1k/2k en las placas de 3,3 V. El HC-SR04 va sobre el eje del
// servo; el servo, con su propia fuente de 5 V y GND común.
#include <Arduino.h>

#if defined(ARDUINO_ARCH_ESP32)
const uint8_t TRIG = 5, ECHO = 6, SERVO_PIN = 18;
#else
const uint8_t TRIG = 12, ECHO = 11, SERVO_PIN = 9;
#endif

const int STEP = 10;               // grados por paso
const unsigned long SETTLE_MS = 120;  // lo que tarda el servo en llegar y quedarse quieto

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

// ---- El HC-SR04: un pulso de 10 µs en TRIG; ECHO queda en alto lo que tarda el eco. ----
// Ida y vuelta a 343 m/s: 58 µs por centímetro. Sin eco en 30 ms (unos 5 m), -1.
long readCm() {
  Serial.flush();   // pulseIn() cuenta vueltas de un lazo: que el puerto serie no le robe ciclos
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  const unsigned long us = pulseIn(ECHO, HIGH, 30000UL);
  return us == 0 ? -1 : (long)((us + 29) / 58);
}

int angle = 0, dir = STEP;
long nearestCm = -1;
int nearestAt = 0, points = 0;

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  servoBegin();
  servoAngle(angle);
  delay(500);
  Serial.println(F("OBJ-02 radar: barriendo"));
}

void loop() {
  servoAngle(angle);
  delay(SETTLE_MS);   // medir con el servo en movimiento mezcla dos direcciones
  const long cm = readCm();
  Serial.print(F("radar: "));
  Serial.print(angle);
  Serial.print(' ');
  Serial.println(cm);
  points++;
  if (cm > 0 && (nearestCm < 0 || cm < nearestCm)) {
    nearestCm = cm;
    nearestAt = angle;
  }
  angle += dir;
  if (angle > 180 || angle < 0) {   // un extremo: fin del barrido
    dir = -dir;
    angle += dir;   // el barrido siguiente empieza midiendo este mismo extremo: 19 puntos cada uno
    Serial.print(F("barrido completo: "));
    Serial.print(points);
    Serial.print(F(" puntos; "));
    if (nearestCm < 0) Serial.println(F("nada a la vista"));
    else {
      Serial.print(F("el mas cercano a "));
      Serial.print(nearestCm);
      Serial.print(F(" cm en "));
      Serial.print(nearestAt);
      Serial.println(F(" grados"));
    }
    nearestCm = -1;
    points = 0;
  }
}
