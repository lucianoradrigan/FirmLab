// Colegio · Puerta corrediza · Solución del desafío (solo para docentes): se cierra sola cuando
// pasan 3 segundos sin nadie cerca.
#include <Arduino.h>
#include <Stepper.h>

const int PASOS_PUERTA = 1024, PIN_TRIG = 12, PIN_ECHO = 7, CERCA_CM = 15;
const unsigned long ESPERA = 3000;
Stepper motor(2048, 8, 10, 9, 11);
bool abierta = false;
unsigned long ultimoVisto = 0;

long medirCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  long tiempo = pulseIn(PIN_ECHO, HIGH, 30000);
  return tiempo == 0 ? 999 : tiempo / 58;
}

void soltarMotor() {
  for (int pin = 8; pin <= 11; pin++) digitalWrite(pin, LOW);
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  Serial.begin(9600);
  motor.setSpeed(12);
  Serial.println("puerta: CERRADA");
}

void loop() {
  if (medirCm() < CERCA_CM) {
    ultimoVisto = millis();
    if (!abierta) {
      motor.step(PASOS_PUERTA);
      abierta = true;
      ultimoVisto = millis();
      Serial.println("puerta: ABIERTA");
      soltarMotor();
    }
  }
  if (abierta && millis() - ultimoVisto > ESPERA) {
    motor.step(-PASOS_PUERTA);
    abierta = false;
    Serial.println("puerta: CERRADA");
    soltarMotor();
  }
  delay(100);
}
