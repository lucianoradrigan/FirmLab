// SYS-09: vuelve a casa. Un robot de dos ruedas con encoders recorre un cuadrado de 1 m y calcula
// dónde está solo con lo que giraron sus ruedas: odometría. FirmLab, línea T2d. Arduino Uno R3.
//
// Conexiones: encoder izquierdo A D2, B D4; derecho A D3, B D5. Driver: PWM izquierdo D9, derecho D10;
//   sentido izquierdo D7, derecho D8 (en alto, atrás). Motores con su fuente y su interruptor; GND común.
// Antes de probar: primero con las ruedas en el aire; después, en el suelo y lejos de una escalera.
// Órdenes por el monitor: cuadrado · recto 500 (mm) · gira 90 (grados)
#include <Arduino.h>
#include <avr/wdt.h>

const uint8_t LA = 2, RA = 3, LB = 4, RB = 5, LDIR = 7, RDIR = 8, LPWM = 9, RPWM = 10;
const float COUNTS = 374 * 2;                     // se cuentan los dos flancos de A
const float MM = PI * 65 / COUNTS;                // mm por cuenta, con la rueda del plano
const float TRACK = 130;                          // distancia entre ruedas del plano, mm
const float FREE = 200.0 / 60 * COUNTS;           // cuentas por segundo a duty completo
const float VMAX = 1100, ACCEL = 2200, KP = 0.012, TAU = 0.12;

volatile long left = 0, right = 0;
void edgeL() { left += (bool)(PIND & _BV(2)) != (bool)(PIND & _BV(4)) ? 1 : -1; }
void edgeR() { right += (bool)(PIND & _BV(3)) != (bool)(PIND & _BV(5)) ? 1 : -1; }

float x = 0, y = 0, th = 0;                       // mm, mm, radianes
long seenL = 0, seenR = 0;

void motor(uint8_t pwm, uint8_t dir, float duty) {
  digitalWrite(dir, duty < 0);
  const uint16_t v = (uint16_t)(min(fabs(duty), 1.0) * 799);
  // Con el comparador en 0 el Timer1 igual da un pulso por periodo: para detener, se le quita el pin.
  const uint8_t bit = pwm == LPWM ? _BV(COM1A1) : _BV(COM1B1);
  if (pwm == LPWM) OCR1A = v;
  else OCR1B = v;
  if (v) TCCR1A |= bit;
  else TCCR1A &= ~bit;
}

void readCounts(long &l, long &r) {
  noInterrupts();
  l = left;
  r = right;
  interrupts();
}

// Odometría: lo que rodó cada rueda desde la última vez mueve y gira al robot.
void odometry() {
  long l, r;
  readCounts(l, r);
  const float dl = (l - seenL) * MM, dr = (r - seenR) * MM;
  seenL = l;
  seenR = r;
  const float turn = (dr - dl) / TRACK, go = (dl + dr) / 2;
  x += go * cos(th + turn / 2);
  y += go * sin(th + turn / 2);
  th += turn;
}

// Lleva cada rueda `dl` y `dr` cuentas más allá, con partida y llegada suaves. Parte de la meta
// anterior y no de donde quedó: así lo que faltó en un tramo no se suma al siguiente.
long goalL = 0, goalR = 0;
void move(long dl, long dr) {
  const long l0 = goalL, r0 = goalR;
  goalL += dl;
  goalR += dr;
  const float D = max(labs(dl), labs(dr));
  if (D == 0) return;
  const float up = min(D / 2, VMAX * VMAX / (2 * ACCEL));
  const float top = sqrt(2 * ACCEL * up), tUp = top / ACCEL, tFlat = (D - 2 * up) / top, tEnd = 2 * tUp + tFlat;
  const unsigned long t0 = millis();
  unsigned long next = t0;
  for (;;) {
    while ((long)(millis() - next) < 0) {}
    next += 10;
    wdt_reset();
    const float t = (millis() - t0) / 1000.0;
    float s, v, a;
    if (t < tUp) { a = ACCEL; v = a * t; s = v * t / 2; }
    else if (t < tUp + tFlat) { a = 0; v = top; s = up + top * (t - tUp); }
    else if (t < tEnd) { const float q = tEnd - t; a = -ACCEL; v = ACCEL * q; s = D - ACCEL * q * q / 2; }
    else { a = v = 0; s = D; }
    long l, r;
    readCounts(l, r);
    const float el = dl * (s / D) - (l - l0), er = dr * (s / D) - (r - r0);
    // lo que se sabe del motor (v y a) más una corrección por lo que falta
    motor(LPWM, LDIR, dl / D * (v + TAU * a) / FREE + KP * el);
    motor(RPWM, RDIR, dr / D * (v + TAU * a) / FREE + KP * er);
    odometry();
    if (t > tEnd + 0.4) break;
  }
  motor(LPWM, LDIR, 0);
  motor(RPWM, RDIR, 0);
}
void straight(float mm) { move(lround(mm / MM), lround(mm / MM)); }
void turnBy(float deg) {
  const long n = lround(radians(deg) * TRACK / 2 / MM);
  move(-n, n);
}

void where(const __FlashStringHelper *what) {
  Serial.print(what);
  Serial.print(F(": x="));
  Serial.print(x, 0);
  Serial.print(F(" y="));
  Serial.print(y, 0);
  Serial.print(F(" rumbo="));
  Serial.println(degrees(atan2(sin(th), cos(th))), 1);
}

void order(const char *word, const float *v) {
  if (!strcmp(word, "cuadrado")) {
    x = y = th = 0;
    for (uint8_t i = 0; i < 4; i++) {
      straight(1000);
      turnBy(90);
      where(F("esquina"));
    }
    Serial.print(F("cierre segun la odometria: "));
    Serial.print(sqrt(x * x + y * y), 0);
    Serial.println(F(" mm"));
  } else if (!strcmp(word, "recto")) {
    straight(constrain(v[0], -2000, 2000));
    where(F("aqui"));
  } else if (!strcmp(word, "gira")) {
    turnBy(constrain(v[0], -360, 360));
    where(F("aqui"));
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

// Tras un reinicio por cuelgue, el vigilante del ATmega328P sigue encendido a unos 16 ms: se apaga antes que nada.
void apagaVigilante() __attribute__((naked, used, section(".init3")));
void apagaVigilante() {
  MCUSR = 0;
  wdt_disable();
}

void setup() {
  Serial.begin(115200);
  for (uint8_t p = LA; p <= RB; p++) pinMode(p, INPUT_PULLUP);
  for (uint8_t p = LDIR; p <= RPWM; p++) pinMode(p, OUTPUT);
  // Timer1 en PWM rápido a 20 kHz, para las dos ruedas
  TCCR1A = _BV(WGM11);
  TCCR1B = _BV(WGM13) | _BV(WGM12) | _BV(CS10);
  ICR1 = 799;
  attachInterrupt(digitalPinToInterrupt(LA), edgeL, CHANGE);
  attachInterrupt(digitalPinToInterrupt(RA), edgeR, CHANGE);
  Serial.println(F("SYS-09 robot listo: pide un cuadrado"));
  wdt_enable(WDTO_250MS);               // si loop() se cuelga, el Uno se reinicia y las ruedas se detienen
}

void loop() {
  wdt_reset();
  orders();
}
