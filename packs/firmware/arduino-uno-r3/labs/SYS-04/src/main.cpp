// SYS-04: la bobina devuelve el golpe. Un solenoide conmutado por un MOSFET desde el Uno: 40 ms a
// plena corriente para que el émbolo entre, y después PWM para sostenerlo sin calentarlo. FirmLab,
// línea T2c. Arduino Uno R3.
//
// Conexiones: D6 → 100 Ω → compuerta del MOSFET (de nivel lógico) y 10 kΩ de la compuerta a GND;
//   fuente a GND; drenador al solenoide; el otro lado del solenoide, a los 12 V de su fuente.
//   Diodo de libre circulación en paralelo con el solenoide, cátodo (la banda) hacia los 12 V.
//   GND de la fuente y del Uno, unidos.
#include <Arduino.h>
#include <avr/wdt.h>

const uint8_t GATE = 6;
const unsigned long PULL_MS = 40, OPEN_MS = 700, CLOSED_MS = 700;
const uint8_t HOLD = 150;      // de 255: sostener pide menos corriente que mover

unsigned long since = 0;
enum { CLOSED, PULLING, HOLDING } state = CLOSED;
unsigned int cycles = 0;

void go(uint8_t next, uint8_t duty) {
  state = (decltype(state))next;
  since = millis();
  analogWrite(GATE, duty);
}

// Tras un reinicio por cuelgue, el vigilante del ATmega328P sigue encendido a unos 16 ms: se apaga antes que nada.
void apagaVigilante() __attribute__((naked, used, section(".init3")));
void apagaVigilante() {
  MCUSR = 0;
  wdt_disable();
}

void setup() {
  // La resistencia de 10 kΩ mantiene cerrado el MOSFET hasta aquí: antes de setup() el pin está al aire.
  pinMode(GATE, OUTPUT);
  digitalWrite(GATE, LOW);
  Serial.begin(115200);
  Serial.println(F("SYS-04 valvula lista"));
  since = millis();
  wdt_enable(WDTO_250MS);               // si loop() se cuelga, el Uno se reinicia y la bobina se apaga
}

void loop() {
  wdt_reset();
  const unsigned long t = millis() - since;
  if (state == CLOSED && t >= CLOSED_MS) {
    go(PULLING, 255);
    Serial.println(F("valvula: abre a plena corriente"));
  } else if (state == PULLING && t >= PULL_MS) {
    go(HOLDING, HOLD);
    Serial.println(F("valvula: sostiene con PWM"));
  } else if (state == HOLDING && t >= OPEN_MS) {
    go(CLOSED, 0);
    Serial.print(F("valvula: cerrada, ciclo "));
    Serial.println(++cycles);
  }
}
