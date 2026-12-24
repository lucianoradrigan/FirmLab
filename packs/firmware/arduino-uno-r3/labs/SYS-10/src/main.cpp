// SYS-10: el eje que busca su cero. Un NEMA 17 mueve un carro con un husillo de 8 mm por vuelta. Al
// encender, nadie sabe dónde quedó el carro: el homing lo busca con un interruptor. FirmLab, línea
// T2d. Arduino Uno R3.
//
// Conexiones: A4988 con STEP D3, DIR D8, ENABLE D7; VMOT con su fuente y 100 µF; GND común.
//   Final de carrera normalmente cerrado entre D2 y GND: si se corta su cable, se lee como apretado.
// Antes de energizar: ajusta la corriente del driver, y ten a mano una parada que corte VMOT.
// Órdenes por el monitor: home · ir 40 (mm) · forzar 1 (se salta el homing: choca)
#include <Arduino.h>

const uint8_t STEP_PIN = 3, DIR_PIN = 8, ENABLE_PIN = 7, HOME_PIN = 2;
const int MICRO = 16;
const float PER_MM = 200.0 * MICRO / 8;       // 400 pulsos por mm: cada uno, 2,5 µm
const float TRAVEL = 100;                     // recorrido útil, mm
const float CRUISE = 35, ACCEL = 60;          // mm/s y mm/s²

long pos = 0;                                 // dónde cree el programa que está, en pulsos
bool known = false, force = false;

inline bool atHome() { return digitalRead(HOME_PIN) == HIGH; }
inline void pulse() {
  PORTD |= _BV(PD3);
  delayMicroseconds(3);
  PORTD &= ~_BV(PD3);
}

// Mueve `n` pulsos con rampa hasta `mmPerS`. Con `seek`, para apenas el interruptor avisa.
bool move(long n, float mmPerS, bool seek) {
  const long total = labs(n);
  digitalWrite(DIR_PIN, n >= 0);
  delayMicroseconds(5);
  unsigned long due = micros(), period = 0;
  for (long i = 0; i < total; i++) {
    if (seek && atHome()) return true;
    if (i % MICRO == 0) {
      const long left = min(i, total - 1 - i) + MICRO;
      const float v = min(mmPerS, sqrt(2 * ACCEL * left / PER_MM));
      period = (unsigned long)(1e6 / (v * PER_MM));
    }
    while ((long)(micros() - due) < 0) {}
    due += period;
    pulse();
    pos += n >= 0 ? 1 : -1;
  }
  return false;
}

bool home() {
  Serial.println(F("home: buscando"));
  known = false;
  // rápido hasta tocarlo, atrás 2 mm, y otra vez lento: el segundo toque es el que vale
  if (!atHome() && !move(-(long)((TRAVEL + 10) * PER_MM), 10, true)) {
    Serial.println(F("ERROR: el interruptor no aparece"));
    return false;
  }
  move((long)(2 * PER_MM), 5, false);
  if (atHome()) {
    Serial.println(F("ERROR: interruptor siempre apretado (cable cortado?)"));
    return false;
  }
  if (!move(-(long)(4 * PER_MM), 1, true)) return false;
  pos = 0;
  known = true;
  Serial.println(F("home: listo, este es el cero"));
  return true;
}

void order(const char *word, const float *v) {
  if (!strcmp(word, "home")) home();
  else if (!strcmp(word, "forzar")) {
    force = v[0] != 0;
    if (force && !known) pos = 0;
    Serial.println(force ? F("forzar: si, supongo que aqui es 0") : F("forzar: no"));
  } else if (!strcmp(word, "ir")) {
    if (!known && !force) {
      Serial.println(F("primero home: no se donde estoy"));
      return;
    }
    if (v[0] < 0 || v[0] > TRAVEL) {
      Serial.println(F("fuera del recorrido"));
      return;
    }
    move(lround(v[0] * PER_MM) - pos, CRUISE, false);
    Serial.print(F("en "));
    Serial.print(pos / PER_MM, 4);
    Serial.println(F(" mm, segun el programa"));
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
  pinMode(STEP_PIN, OUTPUT);
  pinMode(DIR_PIN, OUTPUT);
  pinMode(HOME_PIN, INPUT_PULLUP);
  digitalWrite(ENABLE_PIN, LOW);
  pinMode(ENABLE_PIN, OUTPUT);
  Serial.println(F("SYS-10 eje: 400 pulsos por mm"));
}

void loop() { orders(); }
