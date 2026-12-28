// SYS-05: un actuador lineal con finales de carrera. Va y vuelve, y se detiene al tocar cada
// interruptor. Si un interruptor falla o algo le estorba, la corriente sube: el programa la mide y
// corta. FirmLab, línea T2c. Arduino Uno R3.
//
// Conexiones: driver IN1 D5 e IN2 D6; final de adentro en D2 y de afuera en D3, cada uno a GND
//   (pull-up interno: LOW = tocado); la salida de corriente del driver, 5 V por amperio, en A0.
//   El motor con su fuente; GND común.
// Órdenes por el monitor: sigue (tras un atasco)
#include <Arduino.h>
#include <avr/wdt.h>

const uint8_t IN1 = 5, IN2 = 6, HOME = 2, END = 3, SENSE = A0;
const int LIMIT_MA = 350;               // en marcha usa unos 120 mA; trabado, unos 650
const unsigned long LIMIT_MS = 100;     // más que esto no es el arranque

int8_t dir = 1;
bool jammed = false;
unsigned long over = 0, told = 0, pauseUntil = 0;

void drive(int8_t d) {
  digitalWrite(IN1, d > 0);
  digitalWrite(IN2, d < 0);
}
int milliamps() { return (int)(analogRead(SENSE) * 5000L / 1023 / 5); }

// Tras un reinicio por cuelgue, el vigilante del ATmega328P sigue encendido a unos 16 ms: se apaga antes que nada.
void apagaVigilante() __attribute__((naked, used, section(".init3")));
void apagaVigilante() {
  MCUSR = 0;
  wdt_disable();
}

void setup() {
  Serial.begin(115200);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(HOME, INPUT_PULLUP);
  pinMode(END, INPUT_PULLUP);
  Serial.println(F("SYS-05 actuador listo"));
  wdt_enable(WDTO_250MS);               // si loop() se cuelga, el Uno se reinicia y el actuador se detiene
}

void loop() {
  wdt_reset();
  const unsigned long now = millis();
  if (Serial.available()) {
    while (Serial.available()) Serial.read();
    if (jammed) {
      jammed = false;
      over = 0;
      dir = -dir;                       // sale por donde vino
      Serial.println(F("sigue, al reves"));
    }
  }
  if (jammed || (long)(now - pauseUntil) < 0) {
    drive(0);
    return;
  }
  // El interruptor del lado hacia el que va. El otro puede seguir apretado al salir.
  if (digitalRead(dir > 0 ? END : HOME) == LOW) {
    drive(0);
    Serial.println(dir > 0 ? F("final de afuera: detenido") : F("final de adentro: detenido"));
    dir = -dir;
    over = 0;
    pauseUntil = now + 500;
    return;
  }
  drive(dir);
  const int ma = milliamps();
  if (ma < LIMIT_MA) over = 0;
  else if (over == 0) over = now;
  else if (now - over >= LIMIT_MS) {
    drive(0);
    jammed = true;
    Serial.print(F("ATASCO: "));
    Serial.print(ma);
    Serial.println(F(" mA, corte. Escribe sigue"));
    return;
  }
  if (now - told >= 500) {
    told = now;
    Serial.print(F("corriente: "));
    Serial.print(ma);
    Serial.println(F(" mA"));
  }
}
