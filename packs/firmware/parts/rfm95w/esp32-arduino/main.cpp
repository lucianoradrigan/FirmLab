// Radio LoRa RFM95W en la ESP32-S3-DevKitC-1: MOSI GPIO11, MISO GPIO13, SCK GPIO12, CS GPIO10, RST GPIO14. Solo 3,3 V, y siempre con su antena.
// Escucha. Solo envía si escribes «e»: antes, revisa la banda y la potencia permitidas en tu país.
#include <Arduino.h>
#include <SPI.h>

const uint8_t SELECT = 10, RESET_PIN = 14;
const uint32_t MHZ = 915;                      // América: 915. Europa: 868
const uint8_t SPREADING = 7;                   // el mismo en las dos radios

uint8_t transfer(uint8_t reg, uint8_t value) {
  digitalWrite(SELECT, LOW);
  SPI.transfer(reg);
  const uint8_t v = SPI.transfer(value);
  digitalWrite(SELECT, HIGH);
  return v;
}
uint8_t get(uint8_t reg) { return transfer(reg, 0); }
void set(uint8_t reg, uint8_t value) { transfer(reg | 0x80, value); }

void listen() {
  set(0x0D, 0);
  set(0x01, 0x85);                             // LoRa, recibir sin parar
}

void sendText(const char *text) {
  set(0x01, 0x81);                             // en espera
  set(0x0D, 0x80);                             // su mitad de la memoria
  uint8_t n = 0;
  while (text[n]) set(0x00, text[n++]);
  set(0x22, n);
  set(0x01, 0x83);                             // al aire
  const unsigned long t = millis();
  while (!(get(0x12) & 0x08) && millis() - t < 3000) {}
  Serial.println(get(0x12) & 0x08 ? "enviado" : "error: no salio");
  set(0x12, 0xFF);
  listen();
}

void setup() {
  Serial.begin(115200);
  pinMode(SELECT, OUTPUT);
  digitalWrite(SELECT, HIGH);
  pinMode(RESET_PIN, OUTPUT);
  digitalWrite(RESET_PIN, LOW);
  delay(1);
  digitalWrite(RESET_PIN, HIGH);
  delay(10);
  SPI.begin(12, 13, 11);
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  while (get(0x42) == 0x00 || get(0x42) == 0xFF) {    // el número de su versión
    Serial.println("error: la RFM95W no contesta");
    delay(1000);
  }
  set(0x01, 0x00);                             // a dormir: solo así se cambia a LoRa
  set(0x01, 0x80);
  const uint32_t steps = MHZ * 16384;          // pasos de 61 Hz
  set(0x06, steps >> 16);
  set(0x07, steps >> 8 & 0xFF);
  set(0x08, steps & 0xFF);
  set(0x1D, 0x72);                             // 125 kHz, código 4/5
  set(0x1E, SPREADING << 4 | 0x04);            // con suma de comprobación
  set(0x26, SPREADING > 10 ? 0x0C : 0x04);
  set(0x09, 0x80);                             // 2 dBm: lo mínimo, para la mesa
  Serial.println("lora: escucha");
  listen();
}

void loop() {
  const uint8_t flags = get(0x12);
  if (flags & 0x40) {
    set(0x12, 0xFF);
    if (flags & 0x20) Serial.println("error: llego dañado");
    else {
      set(0x0D, get(0x10));                    // donde empieza el paquete
      Serial.print("llega: ");
      for (uint8_t n = get(0x13); n; n--) Serial.print((char)get(0x00));
      Serial.print("  senal ");
      Serial.print(-137 + get(0x1A));
      Serial.print(" dBm, sobre el ruido ");
      Serial.print((int8_t)get(0x19) / 4.0, 1);
      Serial.println(" dB");
    }
  }
  if (Serial.available() && Serial.read() == 'e') sendText("hola");
}
