// SYS-02: velocidad constante. Un motor con encoder en cuadratura y un PID que lo mantiene a las
// vueltas por minuto que le pides, aunque le frenes el eje. FirmLab, línea T2c.
// ESP32-S3 DevKitC-1 (Arduino-ESP32): el mismo programa del Uno en otros pines.
//
// Conexiones: encoder A en GPIO4 y B en GPIO5; TB6612FNG: AIN1 GPIO6, AIN2 GPIO7, PWMA GPIO15, STBY GPIO16.
//   VM con la fuente del motor; VCC 3V3; GND común. El encoder, a 3V3: con 5 V dañaría los pines.
// Órdenes por el monitor: sp 120 · kp 0.6 · ki 6 · kd 0 · windup 1 (o 0) · stop
#include <Arduino.h>

const uint8_t ENC_A = 4, ENC_B = 5, STBY = 16, AIN1 = 6, AIN2 = 7, PWMA = 15;
const long COUNTS = 374L * 4;             // pulsos por vuelta × 4 flancos
const unsigned long PERIOD_MS = 20;       // el lazo corre a 50 Hz
const float DT = PERIOD_MS / 1000.0;
const float OUT_MAX = 100;                // la salida, en % de duty

volatile long count = 0;
volatile uint8_t before = 0;
// Cada flanco de A o de B pasa de un estado a otro: la tabla dice si fue hacia adelante o hacia atrás.
const DRAM_ATTR int8_t STEP[16] = {0, 1, -1, 0, -1, 0, 0, 1, 1, 0, 0, -1, 0, -1, 1, 0};
void IRAM_ATTR edge() {
  const uint8_t now = (REG_READ(GPIO_IN_REG) >> ENC_A) & 3;   // de una vez: bit 0 = A (GPIO4), bit 1 = B (GPIO5)
  count += STEP[(before << 2) | now];
  before = now;
}

float kp = 0.6, ki = 6, kd = 0;
float setpoint = 100, integral = 0, lastRpm = 0;
bool windup = false;      // true: el error que este lab te deja cometer
long lastCount = 0;
unsigned long next = 0;
uint8_t lines = 0;

// LEDC a 20 kHz, fuera de lo que se oye, con 10 bits: de 0 a 1023.
void motorBegin() {
  pinMode(AIN1, OUTPUT);
  pinMode(AIN2, OUTPUT);
  pinMode(STBY, OUTPUT);
  ledcAttach(PWMA, 20000, 10);
  digitalWrite(STBY, HIGH);
}
void motor(float out) {
  digitalWrite(AIN1, out >= 0);
  digitalWrite(AIN2, out < 0);
  ledcWrite(PWMA, (uint32_t)(fabs(out) * 10.23));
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

// Vigía: si loop() se cuelga, el ESP32 se reinicia y el motor se detiene.
// Corre en el otro núcleo, para no robarle tiempo a las interrupciones del encoder.
volatile unsigned long alive = 0;
void watch(void *) {
  for (;;) {
    delay(100);
    if (millis() - alive > 300) ESP.restart();
  }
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
  alive = millis();
  xTaskCreatePinnedToCore(watch, "vigia", 2048, nullptr, 1, nullptr, 0);
}

void loop() {
  alive = millis();
  orders();
  if ((long)(millis() - next) < 0) return;
  next += PERIOD_MS;
  const long now = count;    // 32 bits: la ESP32 lo lee de una vez, sin parar las interrupciones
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
