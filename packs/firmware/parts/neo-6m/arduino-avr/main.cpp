// Receptor GPS NEO-6M en la Arduino Uno R3: TX D10. Su antena, mirando al cielo.
#include <Arduino.h>
#include <SoftwareSerial.h>

SoftwareSerial gps(10, 11);                   // el 11 no se conecta: no hace falta hablarle

char text[84];
uint8_t length = 0;

// La suma de todo lo que va entre «$» y «*» debe ser la que viene al final.
bool whole() {
  uint8_t sum = 0, i = 1;
  if (text[0] != '$') return false;
  while (i < length && text[i] != '*') sum ^= text[i++];
  return i + 2 < length && strtol(text + i + 1, nullptr, 16) == sum;
}
// El campo número `n`, contando desde las comas.
const char *field(uint8_t n) {
  const char *p = text;
  while (n && *p) n -= *p++ == ',';
  return p;
}
// «5128.67» y «N»: grados y minutos pegados.
void printDegrees(uint8_t n, uint8_t digits, char negative) {
  const char *p = field(n);
  int degrees = 0;
  for (uint8_t i = 0; i < digits; i++) degrees = 10 * degrees + p[i] - '0';
  const float v = degrees + atof(p + digits) / 60;
  Serial.print(*field(n + 1) == negative ? -v : v, 5);
}

void sentence() {                              // $GPGGA: hora, latitud, longitud, calidad, satelites...
  if (!whole()) Serial.println("error: linea incompleta");
  else if (strncmp(text + 3, "GGA", 3) == 0) {
    Serial.print("satelites: ");
    Serial.print(atoi(field(7)));
    if (*field(6) == '0') Serial.println("  sin posicion: a cielo abierto");
    else {
      Serial.print("  lat ");
      printDegrees(2, 2, 'S');
      Serial.print("  lon ");
      printDegrees(4, 3, 'W');
      Serial.println();
    }
  }
}

void setup() {
  Serial.begin(115200);
  gps.begin(9600);
  Serial.println("gps: listo");
}

void loop() {
  if (!gps.available()) return;
  const char c = gps.read();
  if (c == '$') length = 0;                    // empieza otra
  if (c == '\n' || c == '\r') {
    if (length) sentence();
    length = 0;
  } else if (length < sizeof text - 1) {
    text[length++] = c;
    text[length] = 0;
  }
}
