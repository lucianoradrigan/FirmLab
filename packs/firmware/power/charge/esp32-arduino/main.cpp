// Estado del cargador BQ24074: /PGOOD en GPIO4, /CHG en GPIO5 y CHG_OFF (/CE) en GPIO6.
// El chip carga solo; el programa mira, cuenta el tiempo y puede detenerlo.
#include <Arduino.h>

const uint8_t PGOOD = 4, CHG = 5, CHG_OFF = 6;
const unsigned long LIMIT_MS = 7UL * 3600 * 1000;   // el temporizador del chip corta a las 6,2 h

enum State { NO_INPUT, CHARGING, DONE, FAULT };
const char *NAMES[] = {"sin USB", "cargando", "carga completa", "falla: temporizador"};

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
  digitalWrite(CHG_OFF, LOW);                       // en bajo: puede cargar
  pinMode(CHG_OFF, OUTPUT);
}

void loop() {
  static State last = NO_INPUT;
  static unsigned long since = 0;
  const State now = look();
  if (now != last) {
    since = millis();
    Serial.printf("cargador: %s\n", NAMES[now]);
    last = now;
  }
  if (now == CHARGING && millis() - since > LIMIT_MS) {
    digitalWrite(CHG_OFF, HIGH);                    // segunda barrera, por programa
    Serial.println("cargador: detenido, demasiado tiempo");
  }
  // Muy fría o muy caliente, el chip se detiene solo y sigue diciendo "cargando".
}
