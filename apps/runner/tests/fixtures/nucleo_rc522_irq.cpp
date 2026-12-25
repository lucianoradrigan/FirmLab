// Prueba de C3.6: el RC522 avisa por su línea IRQ (D2, PA10). El sketch pide tarjetas (REQA) cada 100 ms y
// nunca consulta ComIrqReg: solo cuenta lo que llega por la interrupción. Registros: hoja de datos del
// MFRC522, sección 9.3.
#include <Arduino.h>
#include <SPI.h>

static const int RC_SS = PA9, RC_IRQ = PA10;
static volatile unsigned hits = 0;

static uint8_t rc(uint8_t address, uint8_t value) {
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  digitalWrite(RC_SS, LOW);
  SPI.transfer(address);
  const uint8_t v = SPI.transfer(value);
  digitalWrite(RC_SS, HIGH);
  SPI.endTransaction();
  return v;
}
static void rcWrite(uint8_t reg, uint8_t value) { rc((reg << 1) & 0x7E, value); }
static uint8_t rcRead(uint8_t reg) { return rc(((reg << 1) & 0x7E) | 0x80, 0); }

void setup() {
  Serial.begin(115200);
  pinMode(RC_SS, OUTPUT);
  digitalWrite(RC_SS, HIGH);
  SPI.begin();
  rcWrite(0x01, 0x0F);  // CommandReg: SoftReset
  delay(50);
  rcWrite(0x15, 0x40);  // TxASKReg: 100 % ASK
  rcWrite(0x14, 0x83);  // TxControlReg: antena encendida
  rcWrite(0x02, 0xA0);  // ComIEnReg: IRqInv y RxIEn, solo «llegó una respuesta»
  rcWrite(0x04, 0x7F);  // ComIrqReg: sin pedidos anteriores
  pinMode(RC_IRQ, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(RC_IRQ), [] { hits++; }, FALLING);
  Serial.println("listo");
}

void loop() {
  static unsigned seen = 0, asked = 0;
  if (hits != seen) {
    seen = hits;
    const uint8_t n = rcRead(0x0A), a = rcRead(0x09), b = rcRead(0x09);
    char line[64];
    snprintf(line, sizeof line, "IRQ %u: %u bytes, ATQA %02X %02X", seen, n, a, b);
    Serial.println(line);
  }
  rcWrite(0x01, 0x00);  // Idle
  rcWrite(0x04, 0x7F);
  rcWrite(0x0A, 0x80);  // FIFO vacía
  rcWrite(0x09, 0x26);  // REQA
  rcWrite(0x01, 0x0C);  // Transceive
  rcWrite(0x0D, 0x87);  // StartSend, 7 bits
  if (++asked % 5 == 0) {
    Serial.print("pedidos ");
    Serial.println(asked);
  }
  delay(100);
}
