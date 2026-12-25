// SYS-03: mover sin perder pasos. Un NEMA 17 detrás de un driver STEP/DIR (A4988 o DRV8825): una
// vuelta son 200 pasos, y con 1/16 de paso, 3200 pulsos. Si arrancas demasiado rápido el rotor no
// alcanza a seguir y pierde pasos: la rampa lo evita. FirmLab, línea T2c.
// ESP32-S3 DevKitC-1 (Arduino-ESP32): el mismo programa del Uno en otros pines.
//
// Conexiones: STEP GPIO4, DIR GPIO5, ENABLE GPIO6 (activo en bajo), MS1 MS2 MS3 a 3V3 (1/16 en el A4988).
//   VMOT con su fuente de 8 a 35 V y 100 µF al lado; VDD 3V3 (el driver acepta de 3 a 5,5 V); GND común.
//   Ajusta la corriente ANTES de conectar el motor. Nunca desconectes el motor con el driver encendido.
// Órdenes por el monitor: vel 900 (pasos/s) · rampa 1 (o 0) · va 1 (vueltas; -1 al revés)
#include <Arduino.h>

const uint8_t STEP_PIN = 4, DIR_PIN = 5, ENABLE_PIN = 6;
const int MICRO = 16;
const long PER_TURN = 200L * MICRO;
const float ACCEL = 2000;     // pasos enteros por segundo, cada segundo

float speedMax = 900;         // pasos enteros por segundo
bool ramp = true;

// Un pulso: el A4988 pide 1 µs en alto y 1 en bajo; el DRV8825, 1,9 µs.
inline void pulse() {
  digitalWrite(STEP_PIN, HIGH);
  delayMicroseconds(3);
  digitalWrite(STEP_PIN, LOW);
}

// Mueve `turns` vueltas. La velocidad se recalcula una vez por paso entero, no en cada micropaso.
void move(float turns) {
  const long full = lround(fabs(turns) * 200);
  digitalWrite(DIR_PIN, turns >= 0);
  digitalWrite(ENABLE_PIN, LOW);
  delay(2);
  const unsigned long t0 = millis();
  unsigned long due = micros();
  for (long i = 0; i < full; i++) {
    float v = speedMax;
    if (ramp) {
      // v² = 2·a·x: cuánto se puede correr a x pasos del principio y del final
      const long x = min(i, full - 1 - i) + 1;
      v = min(speedMax, sqrt(2 * ACCEL * x));
    }
    const unsigned long period = (unsigned long)(1e6 / (v * MICRO));
    for (uint8_t m = 0; m < MICRO; m++) {
      while ((long)(micros() - due) < 0) {}
      due += period;
      pulse();
    }
  }
  Serial.print(F("listo: "));
  Serial.print(full * MICRO);
  Serial.print(F(" pulsos en "));
  Serial.print(millis() - t0);
  Serial.println(F(" ms"));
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
    if (!strcmp(buf, "vel")) {
      speedMax = constrain(v, 10, 1500);
      Serial.print(F("velocidad: "));
      Serial.print(speedMax * 60 / 200, 0);
      Serial.println(F(" rpm"));
    } else if (!strcmp(buf, "rampa")) {
      ramp = v != 0;
      Serial.println(ramp ? F("rampa: si") : F("rampa: no"));
    } else if (!strcmp(buf, "va")) {
      move(constrain(v, -20, 20));
    } else Serial.println(F("orden desconocida"));
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(STEP_PIN, OUTPUT);
  pinMode(DIR_PIN, OUTPUT);
  pinMode(ENABLE_PIN, OUTPUT);
  Serial.print(F("SYS-03 una vuelta = "));
  Serial.print(PER_TURN);
  Serial.println(F(" pulsos"));
  move(1);
}

void loop() { orders(); }
