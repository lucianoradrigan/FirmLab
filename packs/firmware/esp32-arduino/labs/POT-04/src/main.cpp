// POT-04: un cargador lineal quema la diferencia. El MCP73831 dice su estado con un solo pin de tres
// niveles, y el calor se calcula: (5 V - celda) por la corriente.
//
// Conexiones: STAT_3V en GPIO1 y USB_3V en GPIO2, cada uno por un divisor de 10k y 18k. PROG de 2k: 500 mA.
// La 2ACI termina al 7,5 % de esa corriente (37,5 mA) y recarga bajo 4,05 V: hoja DS20001984H, p. 26.
#include <Arduino.h>

const uint8_t STAT = 1, USB = 2;
const float R_PROG = 2000;                       // ohm

const char *stateOf(int statMv, int usbMv) {
  if (usbMv < 2400) return "sin USB";            // menos de 3,75 V: el chip no arranca
  if (statMv < 500) return "cargando";           // STAT en bajo
  if (statMv > 2700) return "completa";          // STAT en alto
  return "sin celda";                            // STAT suelto: queda en el medio
}

void setup() {
  Serial.begin(115200);
  const float amps = 1000.0 / R_PROG;
  Serial.printf("\ncorriente pedida: %.0f mA\n", amps * 1000);
  for (float cell = 3.0; cell < 4.25; cell += 0.4)
    Serial.printf("celda en %.1f V: %.2f W de calor\n", cell, (5.0 - cell) * amps);
}

void loop() {
  const int stat = analogReadMilliVolts(STAT), usb = analogReadMilliVolts(USB);
  Serial.printf("%s (STAT %d mV, USB %d mV)\n", stateOf(stat, usb), stat, usb);
  delay(2000);
}
