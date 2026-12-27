// Estado del cargador BQ24074: /PGOOD en GPIO4, /CHG en GPIO5 y CHG_OFF (/CE) en GPIO6.
// El chip carga solo; el programa mira, cuenta el tiempo y puede detenerlo. Si lo detuvo, solo desconectar
// el USB lo borra: ni mirar de nuevo ni reiniciar el ESP32.
#include <Arduino.h>

const uint8_t PGOOD = 4, CHG = 5, CHG_OFF = 6;
const unsigned long LIMIT_MS = 7UL * 3600 * 1000;   // el temporizador del chip corta a las 6,2 h

enum State { NO_INPUT, CHARGING, DONE, FAULT, STOPPED };
const char *NAMES[] = {"sin USB", "cargando", "carga completa", "falla: temporizador", "detenido, demasiado tiempo"};

RTC_NOINIT_ATTR uint32_t stopped;                    // sobrevive a un reinicio
const uint32_t YES = 0x57A9ED01;

// /CHG parpadea a 2 Hz cuando venció un temporizador: se mira durante un segundo.
State look() {
  if (digitalRead(PGOOD) == HIGH) return NO_INPUT;
  int changes = 0, low = 0;
  int last = digitalRead(CHG);
  for (int i = 0; i < 100; i++) {
    delay(10);
    const int now = digitalRead(CHG);
    changes += now != last;
    low += now == LOW;
    last = now;
  }
  if (changes >= 3) return FAULT;
  return low > 50 ? CHARGING : DONE;
}

void setup() {
  Serial.begin(115200);
  pinMode(PGOOD, INPUT_PULLUP);
  pinMode(CHG, INPUT_PULLUP);
  pinMode(CHG_OFF, OUTPUT);                         // en bajo puede cargar
  digitalWrite(CHG_OFF, stopped == YES);
}

void loop() {
  static State last = NO_INPUT;
  static unsigned long since = 0;
  State now = look();
  if (now == NO_INPUT) stopped = 0;
  else if (now == CHARGING && last == CHARGING && millis() - since > LIMIT_MS) stopped = YES;
  // Detenido, /CHG queda suelto igual que con la celda llena: por eso el motivo se guarda y no se deduce.
  if (stopped == YES) now = STOPPED;
  if (now != last) {
    since = millis();
    digitalWrite(CHG_OFF, now == STOPPED);          // segunda barrera, por programa
    Serial.printf("cargador: %s\n", NAMES[now]);
    last = now;
  }
  // Muy fría o muy caliente, el chip se detiene solo y sigue diciendo "cargando".
}
