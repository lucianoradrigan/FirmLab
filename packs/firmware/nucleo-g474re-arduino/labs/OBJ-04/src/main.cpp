// OBJ-04: cerradura con clave. Un teclado 4×4 recibe la clave; un zumbador confirma cada tecla y
// un servo hace de pestillo. Tres claves malas seguidas bloquean el teclado 10 s. FirmLab,
// Etapa 23: Uno, ESP32-S3 y NUCLEO-G474RE.
//
// Conexiones: Uno y NUCLEO: filas D2–D5, columnas A0–A3, zumbador pasivo D8, servo D9.
//   ESP32-S3: filas 38–41, columnas 14, 17, 21, 47, zumbador 7, servo 18.
//   El servo, con su propia fuente de 5 V y GND común. La clave está en el código solo para
//   aprender: una cerradura de verdad no la guarda en texto ni la imprime.
#include <Arduino.h>

#if defined(ARDUINO_ARCH_ESP32)
const uint8_t ROWS[4] = {38, 39, 40, 41}, COLS[4] = {14, 17, 21, 47};
const uint8_t BUZZER_PIN = 7, SERVO_PIN = 18;
#else
const uint8_t ROWS[4] = {2, 3, 4, 5}, COLS[4] = {A0, A1, A2, A3};
const uint8_t BUZZER_PIN = 8, SERVO_PIN = 9;
#endif
const char KEYS[4][4] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};

const char CODE[] = "1234";        // # confirma, * borra
const uint8_t MAX_LEN = 8, MAX_TRIES = 3;
const unsigned long OPEN_MS = 5000, LOCKOUT_MS = 10000;
const int LOCKED = 0, UNLOCKED = 90;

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

// ---- El teclado: una fila a la vez en bajo; la columna que lee bajo dice la tecla. ----
char scan() {
  for (uint8_t r = 0; r < 4; r++) {
    digitalWrite(ROWS[r], LOW);
    delayMicroseconds(5);
    for (uint8_t c = 0; c < 4; c++)
      if (digitalRead(COLS[c]) == LOW) {
        digitalWrite(ROWS[r], HIGH);
        return KEYS[r][c];
      }
    digitalWrite(ROWS[r], HIGH);
  }
  return 0;
}

// Una tecla nueva, sin rebotes: la misma lectura 20 ms después, y solo al apretar.
char readKey() {
  static char last = 0;
  const char k = scan();
  if (k == last) return 0;
  delay(20);
  if (scan() != k) return 0;
  last = k;
  return k;
}

void beep(unsigned int hz, unsigned long ms) {
  tone(BUZZER_PIN, hz, ms);
  delay(ms);
}

char typed[MAX_LEN + 1];
uint8_t len = 0, tries = 0;
unsigned long openedAt = 0, lockedAt = 0;
bool unlocked = false, blocked = false;

void showTyped() {
  Serial.print(F("clave: "));
  for (uint8_t i = 0; i < len; i++) Serial.print('*');   // nunca la clave misma
  Serial.println();
}

void setup() {
  Serial.begin(115200);
  for (uint8_t r : ROWS) {
    pinMode(r, OUTPUT);
    digitalWrite(r, HIGH);
  }
  for (uint8_t c : COLS) pinMode(c, INPUT_PULLUP);
  servoBegin();
  servoAngle(LOCKED);
  Serial.println(F("OBJ-04 cerradura: cerrada; escribe la clave y #"));
}

void loop() {
  const unsigned long now = millis();
  if (unlocked && now - openedAt >= OPEN_MS) {
    unlocked = false;
    servoAngle(LOCKED);
    Serial.println(F("cerradura: cerrada"));
  }
  if (blocked && now - lockedAt >= LOCKOUT_MS) {
    blocked = false;
    tries = 0;
    Serial.println(F("teclado: desbloqueado"));
  }
  const char k = readKey();
  if (!k) return;
  Serial.print(F("tecla: "));
  Serial.println(k);
  if (blocked) {
    beep(220, 150);
    return;
  }
  if (k == '*') {
    len = 0;
    beep(660, 60);
    showTyped();
  } else if (k == '#') {
    typed[len] = '\0';
    if (strcmp(typed, CODE) == 0) {
      tries = 0;
      unlocked = true;
      openedAt = millis();
      servoAngle(UNLOCKED);
      Serial.println(F("cerradura: abierta"));
      beep(880, 80);
      beep(1320, 120);
    } else {
      tries++;
      Serial.print(F("clave incorrecta (intento "));
      Serial.print(tries);
      Serial.println(F(")"));
      beep(196, 400);
      if (tries >= MAX_TRIES) {
        blocked = true;
        lockedAt = millis();
        Serial.println(F("teclado: bloqueado 10 s"));
      }
    }
    len = 0;
  } else if (len < MAX_LEN) {
    typed[len++] = k;
    beep(1000, 40);
    showTyped();
  }
}
