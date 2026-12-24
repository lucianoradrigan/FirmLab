// SYS-11: el ángulo sin contacto. Un AS5600 mira un imán pegado al eje y entrega su ángulo en 12
// bits por I2C; el programa lo lee, cuenta las vueltas y vigila si el imán está bien puesto. FirmLab,
// línea T2d. Arduino Uno R3.
//
// Conexiones: SDA A4, SCL A5, DIR a GND. Alimentación de 5 V según el módulo. El imán, diametral,
//   centrado sobre el chip y a la distancia que pide su hoja de datos.
// Antes de girar el eje: mangas, pelo y cables lejos.
// Órdenes por el monitor: cero (este ángulo pasa a ser 0)
#include <Arduino.h>
#include <Wire.h>

const uint8_t AS5600 = 0x36, STATUS = 0x0B, RAW_ANGLE = 0x0C;
const uint8_t MD = 0x20, ML = 0x10, MH = 0x08;   // hay imán, débil, fuerte

int last = -1;
long turns = 0;
int zero = 0;
uint8_t seen = 0xFF;

uint8_t read(uint8_t reg, uint8_t n, uint8_t *out) {
  Wire.beginTransmission(AS5600);
  Wire.write(reg);
  if (Wire.endTransmission(false)) return 0;
  const uint8_t got = Wire.requestFrom(AS5600, n);
  for (uint8_t i = 0; i < got; i++) out[i] = Wire.read();
  return got;
}

void order(const char *word, const float *) {
  if (!strcmp(word, "cero")) {
    zero = last;
    turns = 0;
    Serial.println(F("cero: aqui"));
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
  Wire.begin();
  Serial.println(F("SYS-11 resolucion: 360 / 4096 = 0.0879 grados"));
}

void loop() {
  orders();
  static unsigned long next = 0, tell = 0;
  if ((long)(millis() - next) < 0) return;
  next += 5;                                      // 200 lecturas por segundo
  uint8_t status = 0, b[2] = {0, 0};
  if (!read(STATUS, 1, &status) || read(RAW_ANGLE, 2, b) != 2) return;
  if (status != seen) {
    seen = status;
    if (!(status & MD)) Serial.println(F("iman: ausente, el angulo no vale"));
    else if (status & ML) Serial.println(F("iman: debil, acercalo"));
    else if (status & MH) Serial.println(F("iman: fuerte, alejalo"));
    else Serial.println(F("iman: bien"));
  }
  if (!(status & MD)) {
    last = -1;
    return;
  }
  const int raw = (b[0] & 0x0F) << 8 | b[1];
  // De 4095 pasa a 0: un salto de más de media vuelta es una vuelta completa.
  if (last >= 0) {
    if (raw - last < -2048) turns++;
    else if (raw - last > 2048) turns--;
  }
  last = raw;
  if ((long)(millis() - tell) < 0) return;
  tell = millis() + 250;
  Serial.print(F("angulo: "));
  Serial.print(((raw - zero + 4096) % 4096) * 360.0 / 4096, 2);
  Serial.print(F(" crudo="));
  Serial.print(raw);
  Serial.print(F(" vueltas="));
  Serial.println(turns);
}
