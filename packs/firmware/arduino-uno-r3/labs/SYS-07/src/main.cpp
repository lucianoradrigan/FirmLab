// SYS-07: arma el ESC. Un motor brushless no se conecta a un pin: un ESC le conmuta las fases y
// escucha un pulso de servo, de 1000 µs (detenido) a 2000 µs (todo). Por seguridad, solo arma si al
// encender ve el mínimo por un rato. FirmLab, línea T2d. Arduino Uno R3.
//
// ANTES de energizar: SIN HÉLICE, motor fijo a la mesa y un interruptor que corte la BATERÍA.
// Conexiones: señal del ESC en D9 y su GND con el GND del Uno. El cable rojo del ESC (su salida de
//   5 V) no se conecta si el Uno ya está con el USB. La batería va solo al ESC.
// Órdenes por el monitor: gas 40 (%) · corta · mal (arranca con gas) · bien (la secuencia correcta)
#include <Arduino.h>
#include <avr/wdt.h>
#include <Servo.h>

const uint8_t ESC_PIN = 9;
const int MIN_US = 1000, MAX_US = 2000;
const unsigned long ARM_MS = 2000;      // este ESC pide 1 s de mínimo; damos el doble

Servo esc;
int us = MIN_US;                        // lo que sale ahora
int target = MIN_US;                    // hacia dónde va, de a poco

void send(int value) {
  us = value;
  esc.writeMicroseconds(us);
}

void armar() {
  target = MIN_US;
  esc.attach(ESC_PIN, 900, 2100);
  send(MIN_US);
  Serial.println(F("minimo: 1000 us, esperando 2 s"));
  delay(ARM_MS);
  Serial.println(F("listo para girar: manos lejos"));
}

void order(const char *word, const float *v) {
  if (!strcmp(word, "gas")) {
    const float pct = constrain(v[0], 0, 100);
    target = MIN_US + (int)(pct * (MAX_US - MIN_US) / 100);
    Serial.print(F("gas: "));
    Serial.print(pct, 0);
    Serial.print(F(" % = "));
    Serial.print(target);
    Serial.println(F(" us"));
  } else if (!strcmp(word, "corta")) {
    target = MIN_US;
    send(MIN_US);                       // cortar no espera ninguna rampa
    Serial.println(F("cortado: 1000 us"));
  } else if (!strcmp(word, "mal")) {
    esc.detach();
    delay(600);                         // el ESC se queda sin señal: hay que armarlo de nuevo
    esc.attach(ESC_PIN, 900, 2100);
    target = 1300;
    send(1300);
    Serial.println(F("arranque con 1300 us: el ESC no arma"));
  } else if (!strcmp(word, "bien")) armar();
  else Serial.println(F("orden desconocida"));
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
  Serial.println(F("SYS-07 sin helice y motor fijo"));
  armar();
  wdt_enable(WDTO_4S);                  // si loop() se cuelga, el Uno se reinicia y el ESC se queda sin señal; armar tarda 2 s
}

void loop() {
  wdt_reset();
  orders();
  // rampa: 10 µs cada 20 ms. Un salto grande pide un golpe de corriente.
  static unsigned long next = 0;
  if ((long)(millis() - next) < 0) return;
  next = millis() + 20;
  if (us != target) send(us + constrain(target - us, -10, 10));
}
