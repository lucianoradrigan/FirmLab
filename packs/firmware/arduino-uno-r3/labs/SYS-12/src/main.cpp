// SYS-12: servos que contestan. Dos servos inteligentes en un solo cable, con el protocolo DYNAMIXEL
// 1.0: cada mensaje lleva un ID y un checksum, y el servo responde. FirmLab, línea T2d. Arduino Uno R3.
//
// Conexiones: TX D11 y RX D10 a un buffer de tres estados (74LS241) y de ahí al cable de datos; D2
//   decide quién habla: en alto, el Uno. Los servos con SU fuente (9 a 12 V) y su interruptor; GND común.
// Antes de energizar: fija los servos y deja libre el giro. Aprietan con fuerza.
// Órdenes por el monitor: ping 1 · lee 1 · mueve 1 200 (grados) · led 1 1 · tarde 1
#include <Arduino.h>
#include <SoftwareSerial.h>

const uint8_t RX_PIN = 10, TX_PIN = 11, DIR_PIN = 2;
const uint8_t PING = 1, READ = 2, WRITE = 3;                 // instrucciones
const uint8_t LED_REG = 25, GOAL = 30, POSITION = 36;        // tabla de control del AX-12A
SoftwareSerial bus(RX_PIN, TX_PIN);
bool late = false;                                           // el error que este lab te deja cometer

// Manda un paquete y espera la respuesta: devuelve cuántos parámetros trajo, o -1.
int talk(uint8_t id, uint8_t code, const uint8_t *params, uint8_t n, uint8_t *answer) {
  while (bus.available()) bus.read();
  digitalWrite(DIR_PIN, HIGH);
  uint8_t sum = id + (n + 2) + code;
  bus.write(0xFF);
  bus.write(0xFF);
  bus.write(id);
  bus.write(n + 2);
  bus.write(code);
  for (uint8_t i = 0; i < n; i++) {
    bus.write(params[i]);
    sum += params[i];
  }
  bus.write((uint8_t)~sum);
  if (late) delay(3);                                        // soltar tarde el cable tapa la respuesta
  digitalWrite(DIR_PIN, LOW);

  uint8_t buf[16], len = 0;
  const unsigned long t0 = millis();
  while (millis() - t0 < 10 && len < sizeof buf) {
    if (!bus.available()) continue;
    buf[len++] = bus.read();
    if (len >= 4 && len == buf[3] + 4) break;
  }
  if (len < 6) {
    Serial.println(len ? F("respuesta rota") : F("nadie contesta"));
    return -1;
  }
  uint8_t check = 0;
  for (uint8_t i = 2; i < len - 1; i++) check += buf[i];
  if (buf[0] != 0xFF || buf[1] != 0xFF || buf[2] != id || (uint8_t)~check != buf[len - 1]) {
    Serial.println(F("checksum malo: hay dos con el mismo ID?"));
    return -1;
  }
  if (buf[4]) {
    Serial.print(F("el servo avisa un error: 0x"));
    Serial.println(buf[4], HEX);
  }
  for (uint8_t i = 0; i < len - 6; i++) answer[i] = buf[5 + i];
  return len - 6;
}

void order(const char *word, const float *v) {
  const uint8_t id = v[0];
  uint8_t answer[8];
  if (!strcmp(word, "ping")) {
    if (talk(id, PING, NULL, 0, answer) >= 0) {
      Serial.print(F("servo "));
      Serial.print(id);
      Serial.println(F(": presente"));
    }
  } else if (!strcmp(word, "lee")) {
    const uint8_t ask[] = {POSITION, 2};
    if (talk(id, READ, ask, 2, answer) == 2) {
      const int raw = answer[0] | answer[1] << 8;
      Serial.print(F("servo "));
      Serial.print(id);
      Serial.print(F(": "));
      Serial.print(raw * 300.0 / 1023, 1);
      Serial.println(F(" grados"));
    }
  } else if (!strcmp(word, "mueve")) {
    const int raw = lround(v[1] * 1023 / 300);
    const uint8_t data[] = {GOAL, (uint8_t)(raw & 0xFF), (uint8_t)(raw >> 8)};
    if (talk(id, WRITE, data, 3, answer) >= 0) Serial.println(F("recibido"));
  } else if (!strcmp(word, "led")) {
    const uint8_t data[] = {LED_REG, (uint8_t)(v[1] != 0)};
    if (talk(id, WRITE, data, 2, answer) >= 0) Serial.println(F("recibido"));
  } else if (!strcmp(word, "tarde")) {
    late = v[0] != 0;
    Serial.println(late ? F("tarde: si") : F("tarde: no"));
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
  pinMode(DIR_PIN, OUTPUT);
  bus.begin(57600);
  Serial.println(F("SYS-12 bus de servos a 57600"));
  const float one[3] = {1, 0, 0}, two[3] = {2, 0, 0};
  order("ping", one);
  order("ping", two);
}

void loop() { orders(); }
