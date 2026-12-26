// Motor con encoder y un TB6612FNG en la ESP32-S3-DevKitC-1: A GPIO4, B GPIO5, AIN1 GPIO10, AIN2 GPIO11, PWMA GPIO12, STBY GPIO13.
// El motor va a VM con SU fuente; GND común.
#include <Arduino.h>

const uint8_t A = 4, B = 5, AIN1 = 10, AIN2 = 11, PWMA = 12, STBY = 13;
const long COUNTS = 374L * 4;          // por vuelta del eje: cuatro flancos por pulso
volatile long count = 0;

#if defined(ARDUINO_ARCH_ESP32)
#define FAST IRAM_ATTR
#else
#define FAST
#endif

void FAST edgeA() { count += digitalRead(A) == digitalRead(B) ? -1 : 1; }
void FAST edgeB() { count += digitalRead(A) == digitalRead(B) ? 1 : -1; }

void drive(int speed) {                // -255..255
  digitalWrite(AIN1, speed > 0);
  digitalWrite(AIN2, speed < 0);
  analogWrite(PWMA, abs(speed));
}

void setup() {
  Serial.begin(115200);
  pinMode(A, INPUT_PULLUP);
  pinMode(B, INPUT_PULLUP);
  pinMode(AIN1, OUTPUT);
  pinMode(AIN2, OUTPUT);
  pinMode(STBY, OUTPUT);
  attachInterrupt(digitalPinToInterrupt(A), edgeA, CHANGE);
  attachInterrupt(digitalPinToInterrupt(B), edgeB, CHANGE);
  digitalWrite(STBY, HIGH);
  Serial.println("encoder: listo");
}

void loop() {
  static const int steps[] = {255, 128, 0, -255};
  static uint8_t i = 0, n = 0;
  static long before = 0;
  if (n == 0) drive(steps[i]);
  delay(250);
  noInterrupts();                      // en el Uno un long se lee en cuatro partes
  const long now = count;
  interrupts();
  Serial.print("rpm: ");
  Serial.print((now - before) * 60.0 * 4 / COUNTS, 0);
  Serial.print(" vueltas: ");
  Serial.println((float)now / COUNTS, 2);
  before = now;
  if (++n == 6) {
    n = 0;
    i = (i + 1) % 4;
  }
}
