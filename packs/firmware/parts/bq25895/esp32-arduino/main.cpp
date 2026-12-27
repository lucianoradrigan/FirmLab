// BQ25895 en la ESP32-S3-DevKitC-1: SDA GPIO8, SCL GPIO9. Carga con el límite de la celda, no con el del cargador.
// NCR18650B: 1,625 A como máximo, y la mitad bajo 10 C. El chip carga solo, a 2,048 A, antes de que hable el
// programa y si se cuelga: por eso la entrada queda en 500 mA. Con 5 o 9 V no alcanza para pasar el límite.
#include <Arduino.h>
#include <Wire.h>

const uint8_t CHIP = 0x6A;
const int CELL_MA = 1536, COOL_MA = 704;   // con el error del chip, bajo el límite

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

void setup() {
  Serial.begin(115200);
  Wire.begin(8, 9);
  bool ok = write8(0x04, COOL_MA / 64);            // corriente: empieza suave
  ok &= write8(0x07, 0x9D);                        // perro guardián de 40 s, termina sola
  ok &= write8(0x06, (4192 - 3840) / 16 << 2 | 2); // 4,192 V: nunca sobre 4,20
  ok &= write8(0x00, 0x40 | (500 - 100) / 50);     // 500 mA de entrada: el perro guardián no lo borra
  ok &= write8(0x02, 0x70);                        // mide cada segundo
  Serial.println(ok ? "bq25895: listo" : "error: el BQ25895 no contesta");
  delay(1100);                                     // su primera medición tarda 1 s
}

void loop() {
  static const char *const STAGE[] = {"sin cargar", "precarga", "carga rapida", "completa"};
  write8(0x03, 0x5A);                              // aquí estoy: el perro guardián parte de cero
  const int status = read8(0x0B), fault = read8(0x0C);
  if (status < 0 || fault < 0) {
    Serial.println("error: el BQ25895 no contesta");
  } else {
    const float ts = 21 + (read8(0x10) & 0x7F) * 0.465;   // termistor, en % de su referencia
    const bool cool = ts > 68;                     // bajo unos 10 C
    write8(0x04, (cool ? COOL_MA : CELL_MA) / 64); // el chip no lo hace solo
    Serial.print(STAGE[status >> 3 & 3]);
    Serial.print(": celda ");
    Serial.print(2.304 + (read8(0x0E) & 0x7F) * 0.020, 2);
    Serial.print(" V, ");
    Serial.print((read8(0x12) & 0x7F) * 50);
    Serial.print(" mA");
    if (cool) Serial.print(", fria");
    if (fault & 0x3F) {
      Serial.print(", falla 0x");
      Serial.print(fault & 0x3F, HEX);
    }
    Serial.println();
  }
  delay(1000);
}
