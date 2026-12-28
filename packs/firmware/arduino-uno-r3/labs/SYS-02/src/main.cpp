// SYS-02: velocidad constante. Un motor con encoder en cuadratura y un PID que lo mantiene a las
// vueltas por minuto que le pides, aunque le frenes el eje. FirmLab, línea T2c. Arduino Uno R3.
//
// Conexiones: encoder A en D2 (INT0) y B en D3 (INT1); TB6612FNG: AIN1 D7, AIN2 D8, PWMA D9, STBY D6.
//   VM con la fuente del motor; VCC 5 V; GND común.
// Órdenes por el monitor: sp 120 · kp 0.6 · ki 6 · kd 0 · windup 1 (o 0) · stop
#include <Arduino.h>
#include <avr/wdt.h>

const uint8_t ENC_A = 2, ENC_B = 3, STBY = 6, AIN1 = 7, AIN2 = 8, PWMA = 9;
const long COUNTS = 374L * 4;             // pulsos por vuelta × 4 flancos
const unsigned long PERIOD_MS = 20;       // el lazo corre a 50 Hz
const float DT = PERIOD_MS / 1000.0;
const float OUT_MAX = 100;                // la salida, en % de duty

volatile long count = 0;
volatile uint8_t before = 0;
// Cada flanco de A o de B pasa de un estado a otro: la tabla dice si fue hacia adelante o hacia atrás.
const int8_t STEP[16] = {0, 1, -1, 0, -1, 0, 0, 1, 1, 0, 0, -1, 0, -1, 1, 0};
void edge() {
  const uint8_t p = PIND;
  const uint8_t now = ((p >> 2) & 1) | ((p >> 2) & 2);   // bit 0 = A (D2), bit 1 = B (D3)
  count += STEP[(before << 2) | now];
  before = now;
}

float kp = 0.6, ki = 6, kd = 0;
float setpoint = 100, integral = 0, lastRpm = 0;
bool windup = false;      // true: el error que este lab te deja cometer
long lastCount = 0;
unsigned long next = 0;
uint8_t lines = 0;

// Timer1 en PWM rápido con tope 799: 16 MHz / 800 = 20 kHz, fuera de lo que se oye.
void motorBegin() {
  pinMode(PWMA, OUTPUT);
  pinMode(AIN1, OUTPUT);
  pinMode(AIN2, OUTPUT);
  pinMode(STBY, OUTPUT);
  TCCR1A = _BV(WGM11);
  TCCR1B = _BV(WGM13) | _BV(WGM12) | _BV(CS10);
  ICR1 = 799;
  digitalWrite(STBY, HIGH);
}
void motor(float out) {
  digitalWrite(AIN1, out >= 0);
  digitalWrite(AIN2, out < 0);
  const uint16_t v = (uint16_t)(fabs(out) * 7.99);
  // Con el comparador en 0 el Timer1 igual da un pulso por periodo: para detener, se le quita el pin.
  OCR1A = v;
  if (v) TCCR1A |= _BV(COM1A1);
  else TCCR1A &= ~_BV(COM1A1);
}

float pid(float target, float rpm) {
  const float error = target - rpm;
  const float grown = integral + ki * error * DT;
  const float raw = kp * error + grown - kd * (rpm - lastRpm) / DT;   // derivada de la medida
  const float out = constrain(raw, -OUT_MAX, OUT_MAX);
  // Con la salida en el tope, seguir sumando error solo sirve para tardar más en volver.
  const bool pushing = raw != out && (error > 0) == (raw > out);
  if (windup || !pushing) integral = grown;
  lastRpm = rpm;
  return out;
}

void orders() {
  static char buf[24];
  static uint8_t n = 0;
  while (Serial.available()) {
    const char c = Serial.read();
    if (c != '\n' && c != '\r') {
      if (n < sizeof buf - 1) buf[n++] = c;
      continue;
    }
    buf[n] = 0;
    if (n == 0) continue;
    n = 0;
    char *space = strchr(buf, ' ');
    const float v = space ? atof(space + 1) : 0;
    if (space) *space = 0;
    if (!strcmp(buf, "sp")) setpoint = constrain(v, -300, 300);
    else if (!strcmp(buf, "kp")) kp = v;
    else if (!strcmp(buf, "ki")) ki = v;
    else if (!strcmp(buf, "kd")) kd = v;
    else if (!strcmp(buf, "windup")) windup = v != 0;
    else if (!strcmp(buf, "stop")) setpoint = 0;
    else {
      Serial.println(F("orden desconocida"));
      continue;
    }
    Serial.print(F("ok "));
    Serial.print(buf);
    Serial.print(' ');
    Serial.println(v, 3);
  }
}

// Tras un reinicio por cuelgue, el vigilante del ATmega328P sigue encendido a unos 16 ms: se apaga antes que nada.
void apagaVigilante() __attribute__((naked, used, section(".init3")));
void apagaVigilante() {
  MCUSR = 0;
  wdt_disable();
}

void setup() {
  Serial.begin(115200);
  pinMode(ENC_A, INPUT_PULLUP);
  pinMode(ENC_B, INPUT_PULLUP);
  motorBegin();
  attachInterrupt(digitalPinToInterrupt(ENC_A), edge, CHANGE);
  attachInterrupt(digitalPinToInterrupt(ENC_B), edge, CHANGE);
  Serial.println(F("SYS-02 velocidad constante lista"));
  next = millis();
  wdt_enable(WDTO_250MS);               // si loop() se cuelga, el Uno se reinicia y el motor se detiene
}

void loop() {
  wdt_reset();
  orders();
  if ((long)(millis() - next) < 0) return;
  next += PERIOD_MS;
  noInterrupts();
  const long now = count;
  interrupts();
  const float rpm = (now - lastCount) * 60.0 / COUNTS / DT;
  lastCount = now;
  const float out = pid(setpoint, rpm);
  motor(out);
  if (++lines >= 5) {   // una línea cada 100 ms
    lines = 0;
    Serial.print(F("pid: "));
    Serial.print(setpoint, 0);
    Serial.print(' ');
    Serial.print(rpm, 1);
    Serial.print(' ');
    Serial.print(out, 1);
    Serial.print(F(" n="));
    Serial.println(now);
  }
}
