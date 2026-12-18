// OBJ-01: barrera de estacionamiento. Un HC-SR04 mira la entrada; cuando un auto se queda cerca,
// un servo levanta la barrera, y la baja cuando el auto se fue. FirmLab, Etapa 23: el mismo
// programa en el Uno (Arduino AVR), la ESP32-S3 (Arduino-ESP32) y la NUCLEO-G474RE (STM32duino).
//
// Conexiones (ficha de cada pieza en /parts):
//   Uno y NUCLEO: TRIG D12, ECHO D11, servo D9.  ESP32-S3 DevKitC-1: TRIG 5, ECHO 6, servo 18.
//   El HC-SR04 se alimenta con 5 V y su ECHO sale a 5 V: en la ESP32 y la NUCLEO va por un
//   divisor (1 kΩ en serie, 2 kΩ a GND: 3,3 V). El servo, con su propia fuente de 5 V y GND común.
#include <Arduino.h>

#if defined(ARDUINO_ARCH_ESP32)
const uint8_t TRIG = 5, ECHO = 6, SERVO_PIN = 18;
#else
const uint8_t TRIG = 12, ECHO = 11, SERVO_PIN = 9;
#endif

const long OPEN_CM = 20;           // un auto más cerca que esto pide abrir…
const long CLEAR_CM = 30;          // …y la barrera se cierra solo con la entrada más lejos que esto
const unsigned long HOLD_MS = 500;  // el auto tiene que quedarse cerca medio segundo
const unsigned long CLOSE_MS = 2000;  // y la entrada, despejada dos segundos
const int DOWN = 0, UP = 90;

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

bool raised = false;
unsigned long since = 0;   // desde cuándo se cumple la condición para cambiar

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  servoBegin();
  servoAngle(DOWN);
  Serial.println(F("OBJ-01 barrera lista: cerrada"));
}

void loop() {
  const long cm = readCm();
  if (cm < 0) Serial.println(F("distancia: sin eco"));
  else {
    Serial.print(F("distancia: "));
    Serial.print(cm);
    Serial.println(F(" cm"));
  }
  // Entre OPEN_CM y CLEAR_CM no cambia nada: la histéresis evita que la barrera tiemble cuando
  // el auto está justo en el límite y la medición salta un centímetro arriba y abajo.
  const bool near = cm >= 0 && cm < OPEN_CM;
  const bool clear = cm < 0 || cm > CLEAR_CM;
  const bool wants = raised ? clear : near;
  if (!wants) since = millis();
  else if (millis() - since >= (raised ? CLOSE_MS : HOLD_MS)) {
    raised = !raised;
    servoAngle(raised ? UP : DOWN);
    if (raised) {
      Serial.print(F("barrera: abierta ("));
      Serial.print(cm);
      Serial.println(F(" cm)"));
    } else Serial.println(F("barrera: se cierra (entrada despejada)"));
    since = millis();
  }
  delay(200);
}
