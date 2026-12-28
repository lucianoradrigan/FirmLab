// SYS-01: elige tu batería. Un motor de 6 V detrás de un driver, alimentado por una LiPo de 1, 2 o
// 3 celdas. El programa mide el pack, limita el PWM para no pasar de la tensión del motor, avisa
// cuando la batería está baja y corta antes de dañarla. FirmLab, línea T2c. Arduino Uno R3.
//
// Conexiones: + del pack → fusible → interruptor → VM del driver. PWM del driver en D9.
//   Divisor para medir: + del pack ─ 20 kΩ ─ A0 ─ 10 kΩ ─ GND (A0 ve un tercio: 12,6 V → 4,2 V).
//   El GND del pack, el del driver y el del Uno, unidos. El pack nunca va a 5V, 3V3 ni a un pin.
#include <Arduino.h>
#include <avr/wdt.h>

const uint8_t VBAT = A0, MOTOR = 9;
const float DIVIDER = 3.0;
const float VREF = 5.0;       // el ADC compara con el 5 V del Uno: mídelo con un multímetro
const float MOTOR_V = 6.0;    // la tensión nominal del motor
const float CELL_FULL = 4.2;  // LiPo llena
const float CELL_LOW = 3.3;   // aviso: margen elegido, puedes cambiarlo
const float CELL_MIN = 3.0;   // por debajo, la celda se daña

uint8_t cells = 0;
bool off = false, low = false;

float packVolts() {
  long sum = 0;
  for (uint8_t i = 0; i < 16; i++) sum += analogRead(VBAT);
  return sum / 16.0 * VREF / 1023.0 * DIVIDER;
}

// Con el motor quieto: hasta 4,2 V es una celda; hasta 8,4 V, dos. Una 2S casi vacía y una 1S llena
// no se confunden (6,0 contra 4,2), pero tampoco es infalible: lee siempre la etiqueta del pack.
uint8_t countCells(float v) { return v < 5.0 ? 1 : v < 8.7 ? 2 : 3; }

// Tras un reinicio por cuelgue, el vigilante del ATmega328P sigue encendido a unos 16 ms: se apaga antes que nada.
void apagaVigilante() __attribute__((naked, used, section(".init3")));
void apagaVigilante() {
  MCUSR = 0;
  wdt_disable();
}

void setup() {
  Serial.begin(115200);
  pinMode(MOTOR, OUTPUT);
  Serial.println(F("SYS-01 bateria lista"));
  wdt_enable(WDTO_1S);                  // si loop() se cuelga, el Uno se reinicia y el motor se detiene
}

void loop() {
  wdt_reset();
  const float v = packVolts();
  const uint8_t seen = countCells(v);
  // Un pack distinto (más celdas que antes, o el primero): se vuelve a empezar.
  if (cells == 0 || seen > cells || v > cells * CELL_FULL + 0.3 || v < cells * 2.5) {
    cells = seen;
    off = low = false;
    Serial.print(F("pack: "));
    Serial.print(cells);
    Serial.println(F("S"));
  }
  const float cell = v / cells;
  if (!off && cell <= CELL_MIN + 0.02) {
    off = true;
    Serial.println(F("CORTE: 3.0 V por celda, motor detenido"));
  } else if (!low && cell <= CELL_LOW) {
    low = true;
    Serial.println(F("bateria baja: termina y cambia el pack"));
  }
  // El límite se calcula con el pack lleno: aunque baje, el motor nunca pasa de su tensión.
  const float limit = min(1.0, MOTOR_V / (cells * CELL_FULL));
  const uint8_t duty = off ? 0 : (uint8_t)(limit * 255);
  analogWrite(MOTOR, duty);
  Serial.print(F("bateria: "));
  Serial.print(v, 2);
  Serial.print(F(" V, celda "));
  Serial.print(cell, 2);
  Serial.print(F(" V, duty "));
  Serial.print((int)(duty * 100L / 255));
  Serial.println(F(" %"));
  delay(400);
}
