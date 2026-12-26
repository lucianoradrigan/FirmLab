// Estado del MCP73831 con un solo pin: STAT tiene tres estados y el divisor los baja a 3,3 V.
// STAT_3V en GPIO1 y USB_3V en GPIO2 (los dos leídos por el ADC).
#include <Arduino.h>

const uint8_t STAT = 1, USB = 2;
const float R_PROG = 2000;                  // ohm

const char *state(int statMv, int usbMv) {
  if (usbMv < 2400) return "sin USB";       // menos de 3,75 V: el chip no arranca
  if (statMv < 500) return "cargando";      // STAT en bajo
  if (statMv > 2700) return "completa";     // STAT en alto
  return "sin celda";                       // STAT suelto: queda en el medio
}

void setup() {
  Serial.begin(115200);
  Serial.printf("corriente de carga: %.0f mA\n", 1000.0 / R_PROG * 1000);
  // Lo que disipa con la celda en 3,0 V: por eso baja la corriente al calentarse.
  Serial.printf("calor al empezar: %.2f W\n", (5.0 - 3.0) * 1000.0 / R_PROG);
}

void loop() {
  const int stat = analogReadMilliVolts(STAT);
  const int usb = analogReadMilliVolts(USB);
  Serial.printf("%s (STAT %d mV, USB %d mV)\n", state(stat, usb), stat, usb);
  delay(2000);
}
