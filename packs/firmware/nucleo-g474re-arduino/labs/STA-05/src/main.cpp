// STA-05: SPI en la NUCLEO-G474RE con STM32duino. Lee los ocho canales de un MCP3008 (ADC de 10
// bits) por SPI1 del conector Arduino y los muestra cada medio segundo.
//
// SPI1: SCK D13 (PA5), MISO D12 (PA6), MOSI D11 (PA7); CS en D7 (PA8), un GPIO que maneja el
// sketch. D13 es también LD2: el LED parpadea con el reloj del bus. El MCP3008 va a 3,3 V
// (VDD y VREF): así cada cuenta vale 3,3 V / 1024.
//
// Cada lectura son tres bytes (hoja de datos del MCP3008, «Using the MCP3008 with
// microcontroller SPI ports»): 0x01 (inicio), el modo y el canal en el nibble alto, y un byte de
// relleno. La respuesta trae los 10 bits en los dos últimos.
#include <Arduino.h>
#include <SPI.h>

static const int CS = PA8;  // D7
// 1 MHz: el MCP3008 admite 1,35 MHz a 2,7 V (hoja de datos); modo 0, el bit más alto primero.
static const SPISettings MCP3008_SPI(1000000, MSBFIRST, SPI_MODE0);

static int readChannel(int channel) {
  SPI.beginTransaction(MCP3008_SPI);
  digitalWrite(CS, LOW);
  SPI.transfer(0x01);
  const uint8_t high = SPI.transfer((uint8_t)(0x80 | (channel << 4)));  // single-ended
  const uint8_t low = SPI.transfer(0x00);
  digitalWrite(CS, HIGH);
  SPI.endTransaction();
  return ((high & 0x03) << 8) | low;
}

void setup() {
  Serial.begin(115200);
  pinMode(CS, OUTPUT);
  digitalWrite(CS, HIGH);
  SPI.begin();
  Serial.println("STA-05: MCP3008 por SPI1, CS en D7 (PA8)");
}

void loop() {
  char out[96];
  int n = snprintf(out, sizeof out, "MCP3008:");
  for (int ch = 0; ch < 8; ch++) n += snprintf(out + n, sizeof out - n, " %d", readChannel(ch));
  Serial.println(out);
  const int raw = readChannel(0);
  Serial.print("CH0 = ");
  Serial.print(raw * 3300L / 1023);
  Serial.println(" mV");
  delay(500);
}
