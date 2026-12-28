// BQ76920 en la Arduino Uno R3: SDA A4, SCL A5. Lee tres celdas, balancea la más alta y maneja los cortes.
// SCL y SDA son de 3,3 V: en una placa de 5 V, con un conversor de nivel.
#include <Arduino.h>
#include <avr/wdt.h>
#include <Wire.h>

const uint8_t CHIP = 0x08;
const uint8_t CELL_REG[3] = {0x0C, 0x0E, 0x14};   // VC1, VC2 y VC5: así van tres celdas
const uint8_t CELL_BIT[3] = {0, 1, 4};
float gain = 0.365, offset = 0;                   // mV por cuenta, y mV

bool write8(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

int read8(uint8_t reg) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, (uint8_t)1) != 1) return -1;
  return Wire.read();
}

long read16(uint8_t reg) {
  Wire.beginTransmission(CHIP);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(CHIP, (uint8_t)2) != 2) return -1;
  const long high = Wire.read();
  return high << 8 | Wire.read();
}

// El umbral, en las cuentas del chip: se guardan sus 8 bits del medio.
uint8_t trip(int millivolts) { return (long)((millivolts - offset) / gain) >> 4 & 0xFF; }

// Tras un reinicio por cuelgue, el vigilante del ATmega328P sigue encendido a unos 16 ms: se apaga antes que nada.
// Con un cargador de arranque antiguo no alcanza: si queda reiniciándose, quita toda la alimentación y vuelve a conectar.
void apagaVigilante() __attribute__((naked, used, section(".init3")));
void apagaVigilante() {
  MCUSR = 0;
  wdt_disable();
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  write8(0x01, 0);                                // tras un reinicio, ninguna celda sigue descargándose
  const int g1 = read8(0x50), g2 = read8(0x59), off = read8(0x51);
  if (g1 < 0 || g2 < 0 || off < 0) Serial.println("error: el BQ76920 no contesta");
  gain = (365 + ((g1 & 0x0C) << 1 | g2 >> 5)) / 1000.0;   // cada chip trae la suya
  offset = (int8_t)off;
  write8(0x0B, 0x19);                             // lo pide la hoja
  write8(0x09, trip(4250));                       // corta la carga sobre 4,25 V
  write8(0x0A, trip(2800));                       // y la descarga bajo 2,80 V
  write8(0x04, 0x10);                             // empieza a medir
  delay(300);
  write8(0x00, 0xFF);                             // borra las fallas viejas
  write8(0x05, 0x03);                             // permite cargar y descargar
  Serial.println("bq76920: listo");
  wdt_enable(WDTO_4S);                            // colgado, dejaría una celda descargándose: se reinicia
}

void loop() {
  wdt_reset();
  int mv[3], high = 0, low = 0;
  for (int i = 0; i < 3; i++) {
    mv[i] = (read16(CELL_REG[i]) & 0x3FFF) * gain + offset;
    if (mv[i] > mv[high]) high = i;
    if (mv[i] < mv[low]) low = i;
  }
  const int apart = mv[high] - mv[low];
  const bool balance = apart > 10 && mv[high] > 3700;
  write8(0x01, balance ? 1 << CELL_BIT[high] : 0);
  for (int i = 0; i < 3; i++) {
    Serial.print(mv[i]);
    Serial.print(i < 2 ? " + " : " mV, diferencia ");
  }
  Serial.print(apart);
  if (balance) {
    Serial.print(", baja la ");
    Serial.print(high + 1);
  }
  const int fault = read8(0x00);
  if (fault & 0x04) Serial.print(", CORTE de carga");
  if (fault & 0x08) Serial.print(", CORTE de descarga");
  // Vuelve a permitir solo con margen: justo en el umbral cortaría una y otra vez.
  if ((fault & 0x04 && mv[high] < 4150) || (fault & 0x08 && mv[low] > 3000)) {
    write8(0x00, fault & 0x0C);
    write8(0x05, 0x03);
    Serial.print(", repuesto");
  }
  Serial.println();
  delay(1000);
}
