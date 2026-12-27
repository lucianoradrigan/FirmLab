// SYS-07: arma el ESC, ahora desde una ESP32-S3. Las mismas órdenes que en el Uno; lo que cambia es
// quién hace el pulso: aquí no hay librería Servo, lo hace el periférico LEDC. FirmLab, línea T2d.
//
// ANTES de energizar: SIN HÉLICE, motor fijo a la mesa y un interruptor que corte la BATERÍA.
// Conexiones: señal del ESC en GPIO4 y su GND con el GND de la placa. Son 3,3 V: la mayoría de los
//   ESC los acepta como nivel alto; confírmalo en su manual. El cable rojo del ESC (su salida de 5 V)
//   no se conecta con el USB puesto, y nunca a 3V3. La batería va solo al ESC.
// Órdenes por el monitor: gas 40 (%) · corta · mal (arranca con gas) · bien (la secuencia correcta)
#include <Arduino.h>
#include <Ticker.h>

const uint8_t ESC_PIN = 4;
const uint32_t PWM_HZ = 50;             // un pulso cada 20 ms, como un servo
const uint8_t PWM_BITS = 14;            // lo máximo del LEDC de la S3: pasos de 1,2 µs
const int MIN_US = 1000, MAX_US = 2000;
const unsigned long ARM_MS = 2000;      // este ESC pide 1 s de mínimo; damos el doble

int us = MIN_US;                        // lo que sale ahora
int target = MIN_US;                    // hacia dónde va, de a poco

void send(int value) {
  us = value;
  ledcWrite(ESC_PIN, (uint32_t)us * (1 << PWM_BITS) / 20000);   // µs → cuentas de los 20 ms
}

void armar() {
  target = MIN_US;
  ledcAttach(ESC_PIN, PWM_HZ, PWM_BITS);
  send(MIN_US);
  Serial.println("minimo: 1000 us, esperando 2 s");
  delay(ARM_MS);
  Serial.println("listo para girar: manos lejos");
}

void order(const String &line) {
  if (line.startsWith("gas")) {
    const int pct = constrain(line.substring(3).toInt(), 0, 100);
    target = MIN_US + pct * (MAX_US - MIN_US) / 100;
    Serial.printf("gas: %d %% = %d us\n", pct, target);
  } else if (line == "corta") {
    target = MIN_US;
    send(MIN_US);                       // cortar no espera ninguna rampa
    Serial.println("cortado: 1000 us");
  } else if (line == "mal") {
    ledcDetach(ESC_PIN);
    pinMode(ESC_PIN, OUTPUT);
    digitalWrite(ESC_PIN, LOW);
    delay(600);                         // el ESC se queda sin señal: hay que armarlo de nuevo
    ledcAttach(ESC_PIN, PWM_HZ, PWM_BITS);
    target = 1300;
    send(1300);
    Serial.println("arranque con 1300 us: el ESC no arma");
  } else if (line == "bien") armar();
  else Serial.println("orden desconocida");
}

void orders() {
  static String line;
  while (Serial.available()) {
    const char c = Serial.read();
    if (c == '\n' || c == '\r') {
      line.trim();
      if (line.length()) order(line);
      line = "";
    } else if (line.length() < 31) line += c;
  }
}

// Vigía: si loop() se cuelga, el ESP32 se reinicia y el ESC se queda sin señal; armar tarda 2 s.
Ticker dog;
volatile unsigned long alive = 0;
void watch() {
  if (millis() - alive > 3000) ESP.restart();
}

void setup() {
  Serial.begin(115200);
  Serial.println("SYS-07 sin helice y motor fijo");
  armar();
  alive = millis();
  dog.attach_ms(100, watch);
}

void loop() {
  alive = millis();
  orders();
  // rampa: 10 µs cada 20 ms. Un salto grande pide un golpe de corriente.
  static unsigned long next = 0;
  if ((long)(millis() - next) < 0) return;
  next = millis() + 20;
  if (us != target) send(us + constrain(target - us, -10, 10));
}
