// SYS-06: una placa caliente a la temperatura que pides. La planta es lenta y el sensor llega tarde:
// un PID con ganancias de motor aquí oscila. El calefactor no se enciende a medias: se prende una
// parte de cada segundo. FirmLab, línea T2c. Arduino Uno R3.
//
// Conexiones: D8 → MOSFET de nivel lógico → calefactor de baja tensión con su fuente y un fusible
//   térmico en serie; sensor con amplificador, 0 a 5 V = 0 a 100 °C, en A0. GND común.
//   Nunca red eléctrica en este lab.
// Órdenes por el monitor: sp 60 · kp 4 · ki 0.4 · todo 1 (o 0: sin PID, todo o nada)
#include <Arduino.h>
#include <avr/wdt.h>

const uint8_t HEAT = 8, TEMP = A0;
const unsigned long WINDOW_MS = 1000;   // el calefactor se reparte en ventanas de 1 s
const float MAX_SAFE = 95;              // corte: pase lo que pase con el lazo

float setpoint = 60, kp = 4, ki = 0.4, integral = 0, out = 0;   // la salida, en %
bool onOff = false, cut = false;
unsigned long window = 0;

float celsius() {
  long sum = 0;
  for (uint8_t i = 0; i < 16; i++) sum += analogRead(TEMP);
  return sum / 16.0 * 100.0 / 1023.0;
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
    if (!strcmp(buf, "sp")) setpoint = constrain(v, 0, 85);
    else if (!strcmp(buf, "kp")) kp = v;
    else if (!strcmp(buf, "ki")) ki = v;
    else if (!strcmp(buf, "todo")) onOff = v != 0;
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
  pinMode(HEAT, OUTPUT);
  Serial.begin(115200);
  Serial.println(F("SYS-06 placa termica lista"));
  wdt_enable(WDTO_1S);                  // si loop() se cuelga, el Uno se reinicia y el calefactor se apaga
}

void loop() {
  wdt_reset();
  orders();
  const unsigned long now = millis();
  if (now - window >= WINDOW_MS) {
    window += WINDOW_MS;
    const float t = celsius();
    // Un sensor suelto lee 0 o el tope: las dos cosas apagan el calefactor.
    cut = t > MAX_SAFE || t < 1;
    const float error = setpoint - t;
    if (cut) out = integral = 0;
    else if (onOff) out = error > 0 ? 100 : 0;
    else {
      const float grown = integral + ki * error;
      const float raw = kp * error + grown;
      out = constrain(raw, 0, 100);
      if (raw == out || (error > 0) != (raw > out)) integral = grown;
    }
    Serial.print(F("pid: "));
    Serial.print(setpoint, 0);
    Serial.print(' ');
    Serial.print(t, 1);
    Serial.print(' ');
    Serial.println(out, 0);
    if (cut) Serial.println(F("CORTE: sensor fuera de rango"));
  }
  digitalWrite(HEAT, now - window < (unsigned long)(out * 10));
}
