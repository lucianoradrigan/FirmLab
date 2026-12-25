// SYS-08: brazo que dibuja. Cuatro servos en un PCA9685 (16 salidas PWM por I2C) y la cinemática
// inversa: tú pides un punto en milímetros y el programa calcula los ángulos. FirmLab, línea T2d.
// ESP32-S3 DevKitC-1 (Arduino-ESP32): el mismo programa del Uno, con el bus en GPIO8 y GPIO9.
//
// Conexiones: SDA GPIO8, SCL GPIO9, VCC 3V3 (nunca 5 V: sus pull-ups van a los pines), GND común. Los servos van con SU fuente de 5 V en V+ del
//   PCA9685 (cuatro servos piden varios amperios), con un interruptor que la corte.
// Antes de energizar: nada ni nadie dentro del alcance del brazo (21 cm).
// Órdenes por el monitor: punto 120 0 60 (x y z en mm) · dibuja · casa
#include <Arduino.h>
#include <Wire.h>

const uint8_t SDA_PIN = 8, SCL_PIN = 9;
const uint8_t PCA = 0x40, MODE1 = 0x00, LED0 = 0x06, PRE_SCALE = 0xFE;
const float L0 = 60, L1 = 80, L2 = 80, L3 = 50;     // base, brazo, antebrazo y herramienta, mm
const float PITCH = -90;                            // la herramienta apunta hacia abajo
const float LOW_LIMIT[4] = {-90, 0, -150, -90}, HIGH_LIMIT[4] = {90, 180, 0, 90};
const float ZERO[4] = {90, 0, 180, 90};             // el ángulo del servo cuando el eje está en 0

float now[4] = {0, 90, -90, 0};
float at[3] = {120, 0, 60};

void write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(PCA);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}
uint8_t read8(uint8_t reg) {
  Wire.beginTransmission(PCA);
  Wire.write(reg);
  Wire.endTransmission(false);
  Wire.requestFrom(PCA, (uint8_t)1);
  return Wire.read();
}

void pcaBegin() {
  const int pre = lround(25e6 / (4096.0 * 50)) - 1;   // 25 MHz / (4096 · 50 Hz) − 1 = 121
  write8(MODE1, 0x10);                                // dormido: solo así acepta el preescalador
  write8(PRE_SCALE, pre);
  write8(MODE1, 0x20);                                // despierto, y los registros avanzan solos
  delayMicroseconds(500);                             // el oscilador pide 500 µs
  const uint8_t got = read8(PRE_SCALE);
  Serial.print(F("PCA9685: preescalador "));
  Serial.print(got);
  Serial.print(F(", "));
  Serial.print(25e6 / (4096.0 * (got + 1)), 2);
  Serial.println(F(" Hz"));
}

// Manda los cuatro ángulos en una sola transacción: 16 bytes desde LED0.
void send(const float *q) {
  Wire.beginTransmission(PCA);
  Wire.write(LED0);
  for (uint8_t i = 0; i < 4; i++) {
    const float us = 500 + (q[i] + ZERO[i]) * 2000 / 180;       // 0…180° = 500…2500 µs
    const uint16_t off = lround(us * 4096 * 50.03 / 1e6);
    Wire.write(0);
    Wire.write(0);
    Wire.write(off & 0xFF);
    Wire.write(off >> 8);
  }
  Wire.endTransmission();
}

// Cinemática inversa, codo arriba. false si el punto no se alcanza, con el motivo.
bool inverse(float x, float y, float z, float *q) {
  const float r = sqrt(x * x + y * y);
  const float wr = r - L3 * cos(radians(PITCH)), wz = z - L0 - L3 * sin(radians(PITCH));
  const float d = sqrt(wr * wr + wz * wz);
  if (d > L1 + L2) {
    Serial.println(F("inalcanzable: muy lejos"));
    return false;
  }
  const float cosE = constrain((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
  const float e = -acos(cosE);
  const float s = atan2(wz, wr) - atan2(L2 * sin(e), L1 + L2 * cosE);
  q[0] = degrees(atan2(y, x));
  q[1] = degrees(s);
  q[2] = degrees(e);
  q[3] = PITCH - q[1] - q[2];
  for (uint8_t i = 0; i < 4; i++)
    if (q[i] < LOW_LIMIT[i] || q[i] > HIGH_LIMIT[i]) {
      Serial.print(F("inalcanzable: limite del eje "));
      Serial.println(i);
      return false;
    }
  return true;
}

// Va en línea recta, con partida y llegada suaves: cada 20 ms, un punto más del camino.
bool go(float x, float y, float z, float mmPerS) {
  float q[4];
  if (!inverse(x, y, z, q)) return false;
  const float from[3] = {at[0], at[1], at[2]};
  const float dx = x - from[0], dy = y - from[1], dz = z - from[2];
  const int n = max(10, (int)(sqrt(dx * dx + dy * dy + dz * dz) / mmPerS * 50));
  for (int i = 1; i <= n; i++) {
    const float u = (1 - cos(PI * i / n)) / 2;
    if (!inverse(from[0] + dx * u, from[1] + dy * u, from[2] + dz * u, q)) return false;
    send(q);
    delay(20);
  }
  memcpy(now, q, sizeof now);
  at[0] = x;
  at[1] = y;
  at[2] = z;
  return true;
}

void order(const char *word, const float *v) {
  if (!strcmp(word, "punto")) {
    if (!go(v[0], v[1], v[2], 100)) return;
    Serial.print(F("angulos:"));
    for (uint8_t i = 0; i < 4; i++) {
      Serial.print(' ');
      Serial.print(now[i], 1);
    }
    Serial.println();
  } else if (!strcmp(word, "dibuja")) {
    if (go(110, -30, 40, 100) && go(150, -30, 40, 60) && go(150, 30, 40, 60) && go(110, 30, 40, 60) && go(110, -30, 40, 60))
      Serial.println(F("cuadro listo"));
  } else if (!strcmp(word, "casa")) {
    if (go(120, 0, 60, 100)) Serial.println(F("en casa"));
  } else Serial.println(F("orden desconocida"));
}

// Una orden por línea: palabra y hasta tres números.
void orders() {
  static char buf[32];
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
    float v[3] = {0, 0, 0};
    char *word = strtok(buf, " ");
    for (uint8_t i = 0; i < 3; i++) {
      char *s = strtok(NULL, " ");
      if (s) v[i] = atof(s);
    }
    if (word) order(word, v);
  }
}

void setup() {
  Serial.begin(115200);
  Wire.begin(SDA_PIN, SCL_PIN);
  Serial.println(F("SYS-08 brazo: despeja la mesa"));
  pcaBegin();
  float q[4];
  if (inverse(at[0], at[1], at[2], q)) send(q);
  delay(800);
  Serial.println(F("en casa"));
}

void loop() { orders(); }
