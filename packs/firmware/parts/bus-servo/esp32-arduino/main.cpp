// Servo de bus (AX-12A) en la ESP32-S3-DevKitC-1: TX GPIO17, RX GPIO18, DIR GPIO16.
// TX y RX se juntan en el cable de datos con un buffer 74LS241; DIR en alto: habla la placa.
// El servo va con SU fuente de 9 a 12 V; GND común. Ya configurado a 57600 baudios y con el ID 1.
#include <Arduino.h>

const uint8_t RX_PIN = 18, TX_PIN = 17, DIR_PIN = 16;
HardwareSerial &bus = Serial1;

void send(uint8_t id, uint8_t code, const uint8_t *params, uint8_t n) {
  while (bus.available()) bus.read();
  digitalWrite(DIR_PIN, HIGH);
  uint8_t sum = id + (n + 2) + code;
  const uint8_t head[] = {0xFF, 0xFF, id, (uint8_t)(n + 2), code};
  bus.write(head, sizeof head);
  for (uint8_t i = 0; i < n; i++) {
    bus.write(params[i]);
    sum += params[i];
  }
  bus.write((uint8_t)~sum);
  bus.flush();                                   // hasta que salga el último bit
  digitalWrite(DIR_PIN, LOW);                    // y recién ahí se escucha
}

// La respuesta: FF FF id largo error datos suma. Devuelve la posición, o -1.
int position(uint8_t id) {
  const uint8_t ask[] = {36, 2};
  send(id, 2, ask, 2);
  uint8_t b[8], n = 0;
  for (unsigned long t = millis(); millis() - t < 20 && n < 8;)
    if (bus.available()) b[n++] = bus.read();
  if (n < 8 || b[2] != id) return -1;
  uint8_t sum = 0;
  for (uint8_t i = 2; i < 7; i++) sum += b[i];
  return (uint8_t)~sum == b[7] ? b[5] | b[6] << 8 : -1;
}

void setup() {
  Serial.begin(115200);
  pinMode(DIR_PIN, OUTPUT);
  bus.begin(57600, SERIAL_8N1, RX_PIN, TX_PIN);
  Serial.println("servo de bus: listo");
}

void loop() {
  static const int goals[] = {300, 700, 512};
  for (int goal : goals) {
    const uint8_t data[] = {30, (uint8_t)(goal & 0xFF), (uint8_t)(goal >> 8)};
    send(1, 3, data, 3);
    delay(1200);
    const int at = position(1);
    if (at < 0) Serial.println("error: el servo 1 no contesta");
    else {
      Serial.print("pedido: ");
      Serial.print(goal * 300.0 / 1023, 1);
      Serial.print(" esta en: ");
      Serial.println(at * 300.0 / 1023, 1);
    }
  }
}
