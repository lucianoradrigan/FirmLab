// OBJ-07: a DC motor with inertia behind a TB6612FNG driver. The program never jumps: it moves the
// duty in small steps (a ramp), and to change direction it slows down, brakes and only then turns
// the other way. Type a command and Enter (115200 8N1):
//   rampa N   go to N % little by little     salto N   go to N % at once
//   libre     let the shaft coast            freno     short the motor: it brakes itself
//   invertir  change direction, safely
// The motor's supply goes to the driver's VM, never to a board pin; the grounds are joined.
#include <Arduino.h>

#if defined(ARDUINO_ARCH_ESP32)
const uint8_t AIN1 = 10, AIN2 = 11, PWMA = 12, STBY = 13;
#else
const uint8_t AIN1 = 4, AIN2 = 3, PWMA = 5, STBY = 2;
#endif

const unsigned long STEP_MS = 20;    // one step of the ramp
const int STEP = 5;                  // of 255: from still to full in about one second
const unsigned long BRAKE_MS = 400;  // time to stop before turning the other way

bool forward = true;
int duty = 0;          // what the driver gets now, 0 to 255
int target = 0;        // where the ramp goes
int afterStop = -1;    // the duty to go to once the direction changed; -1: no change under way
unsigned long lastStep = 0;
unsigned long brakeSince = 0;
String line;

void drive() {
  digitalWrite(AIN1, forward ? HIGH : LOW);
  digitalWrite(AIN2, forward ? LOW : HIGH);
}

void coast() {
  digitalWrite(AIN1, LOW);
  digitalWrite(AIN2, LOW);
}

void brake() {
  digitalWrite(AIN1, HIGH);
  digitalWrite(AIN2, HIGH);
}

void stopWith(void (*how)()) {
  how();
  duty = target = 0;
  afterStop = -1;
  analogWrite(PWMA, how == brake ? 255 : 0);
}

void handle(const String &cmd) {
  const int n = constrain(cmd.substring(cmd.indexOf(' ') + 1).toInt(), 0, 100);
  if (cmd.startsWith("rampa")) {
    drive();
    target = n * 255 / 100;
    Serial.print(F("rampa: hacia "));
    Serial.println(n);
  } else if (cmd.startsWith("salto")) {
    drive();
    duty = target = n * 255 / 100;
    analogWrite(PWMA, duty);
    Serial.print(F("salto: "));
    Serial.println(n);
  } else if (cmd == "libre") {
    stopWith(coast);
    Serial.println(F("libre: el eje sigue solo"));
  } else if (cmd == "freno") {
    stopWith(brake);
    Serial.println(F("freno: motor en corto"));
  } else if (cmd == "invertir") {
    afterStop = target;
    target = 0;
    Serial.println(F("invertir: primero baja"));
  } else {
    Serial.println(F("comandos: rampa N, salto N, libre, freno, invertir"));
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(AIN1, OUTPUT);
  pinMode(AIN2, OUTPUT);
  pinMode(PWMA, OUTPUT);
  pinMode(STBY, OUTPUT);
  coast();
  digitalWrite(STBY, HIGH);  // awake: in LOW the driver ignores the rest
  Serial.println(F("OBJ-07 listo: rampa N, salto N, libre, freno, invertir"));
}

void loop() {
  while (Serial.available()) {
    const char c = (char)Serial.read();
    if (c == '\n') {
      line.trim();
      if (line.length()) handle(line);
      line = "";
    } else if (line.length() < 24) {
      line += c;
    }
  }
  if (millis() - lastStep < STEP_MS) return;
  lastStep = millis();
  if (duty != target) {
    duty = duty < target ? min(duty + STEP, target) : max(duty - STEP, target);
    analogWrite(PWMA, duty);
    if (duty == target) {
      Serial.print(F("rampa: lista en "));
      Serial.println(duty * 100L / 255);
      brakeSince = millis();
    }
  } else if (afterStop >= 0 && duty == 0) {
    brake();
    analogWrite(PWMA, 255);
    if (millis() - brakeSince < BRAKE_MS) return;
    forward = !forward;
    analogWrite(PWMA, 0);
    drive();
    target = afterStop;
    afterStop = -1;
    Serial.println(F("invertir: ahora al otro lado"));
  }
}
