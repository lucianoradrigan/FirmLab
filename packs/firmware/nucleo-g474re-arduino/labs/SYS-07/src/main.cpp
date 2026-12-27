// SYS-07: arma el ESC, ahora desde una NUCLEO-G474RE. Las mismas órdenes que en el Uno; lo que cambia
// es quién hace el pulso: aquí lo hace el canal 1 de TIM3, con HardwareTimer. FirmLab, línea T2d.
//
// ANTES de energizar: SIN HÉLICE, motor fijo a la mesa y un interruptor que corte la BATERÍA.
// Conexiones: señal del ESC en D12 (PA6) y su GND con el GND de la placa. Son 3,3 V: la mayoría de los
//   ESC los acepta como nivel alto; confírmalo en su manual. El cable rojo del ESC (su salida de 5 V)
//   no se conecta con el USB puesto, y nunca a 3V3. La batería va solo al ESC.
// Órdenes por el monitor: gas 40 (%) · corta · mal (arranca con gas) · bien (la secuencia correcta)
#include <Arduino.h>
#include <IWatchdog.h>

const uint8_t ESC_PIN = PA6, CANAL = 1;  // TIM3_CH1
const uint32_t PWM_HZ = 50;             // un pulso cada 20 ms, como un servo
HardwareTimer pwm(TIM3);
const int MIN_US = 1000, MAX_US = 2000;
const unsigned long ARM_MS = 2000;      // este ESC pide 1 s de mínimo; damos el doble

int us = MIN_US;                        // lo que sale ahora
int target = MIN_US;                    // hacia dónde va, de a poco

void send(int value) {
  us = value;
  pwm.setCaptureCompare(CANAL, us, MICROSEC_COMPARE_FORMAT);
}

// Conecta TIM3 al pin: 50 Hz, y el primer pulso ya sale con `value`.
void conectar(int value) {
  pwm.setMode(CANAL, TIMER_OUTPUT_COMPARE_PWM1, ESC_PIN);
  pwm.setOverflow(PWM_HZ, HERTZ_FORMAT);
  send(value);
  pwm.refresh();
  pwm.resume();
}

void armar() {
  target = MIN_US;
  conectar(MIN_US);
  Serial.println("minimo: 1000 us, esperando 2 s");
  delay(ARM_MS);
  Serial.println("listo para girar: manos lejos");
}

void order(const String &line) {
  if (line.startsWith("gas")) {
    const int pct = constrain(line.substring(3).toInt(), 0, 100);
    target = MIN_US + pct * (MAX_US - MIN_US) / 100;
    Serial.printf("gas: %d %% = %d us\r\n", pct, target);
  } else if (line == "corta") {
    target = MIN_US;
    send(MIN_US);                       // cortar no espera ninguna rampa
    Serial.println("cortado: 1000 us");
  } else if (line == "mal") {
    pwm.pause();
    pinMode(ESC_PIN, OUTPUT);
    digitalWrite(ESC_PIN, LOW);
    delay(600);                         // el ESC se queda sin señal: hay que armarlo de nuevo
    target = 1300;
    conectar(1300);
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

void setup() {
  Serial.begin(115200);
  Serial.println("SYS-07 sin helice y motor fijo");
  armar();
  IWatchdog.begin(4000000);             // si loop() se cuelga 4 s, la placa se reinicia y el ESC se queda sin señal
}

void loop() {
  IWatchdog.reload();
  orders();
  // rampa: 10 µs cada 20 ms. Un salto grande pide un golpe de corriente.
  static unsigned long next = 0;
  if ((long)(millis() - next) < 0) return;
  next = millis() + 20;
  if (us != target) send(us + constrain(target - us, -10, 10));
}
