// Colegio · Proyecto extra: Puerta corrediza
// Un motor paso a paso avanza de a pasitos contados: por eso sabe cuánto abrió la puerta sin
// mirarla. Cuando el sensor ve algo cerca, la puerta se abre; la próxima vez, se cierra.
//
// Conexiones:
//   plaquita del motor (ULN2003): IN1 → pin 8, IN2 → pin 9, IN3 → pin 10, IN4 → pin 11
//   portapilas de 3 pilas AA: el rojo (+) → el + de la plaquita, el negro (−) → su −, y también a GND
//   HC-SR04: VCC → 5V, GND → GND, TRIG → pin 12, ECHO → pin 7
// El rojo del portapilas NUNCA toca el Arduino: ni en 5V, ni en VIN, ni en un pin. Solo el GND.

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta
#include <Stepper.h>  // la librería que ordena las bobinas del motor

const int PASOS_VUELTA = 2048;    // pasos de una vuelta de este motor (28BYJ-48)
const int PASOS_PUERTA = 1024;    // media vuelta: lo que se corre la puerta
const int PIN_TRIG = 12;
const int PIN_ECHO = 7;
const int CERCA_CM = 15;

// Ojo con el orden: IN1, IN3, IN2, IN4. Así lo pide la librería con esta plaquita.
Stepper motor(PASOS_VUELTA, 8, 10, 9, 11);
bool abierta = false;
bool habiaAlgo = false;

long medirCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  long tiempo = pulseIn(PIN_ECHO, HIGH, 30000);
  if (tiempo == 0) return 999;    // sin eco: no hay nada cerca
  return tiempo / 58;
}

// Apaga las cuatro bobinas: la puerta se queda donde está y las pilas duran más.
void soltarMotor() {
  for (int pin = 8; pin <= 11; pin++) digitalWrite(pin, LOW);
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  Serial.begin(9600);
  motor.setSpeed(12);             // vueltas por minuto: con más de 15 pierde pasos
  Serial.println("puerta: CERRADA");
}

void loop() {
  bool hayAlgo = medirCm() < CERCA_CM;

  // Solo cuando algo ACABA de llegar (antes no había nada).
  if (hayAlgo && !habiaAlgo) {
    if (abierta) {
      Serial.println("puerta: cerrando...");
      motor.step(-PASOS_PUERTA);  // los mismos pasos, al revés
      Serial.println("puerta: CERRADA");
    } else {
      Serial.println("puerta: abriendo...");
      motor.step(PASOS_PUERTA);
      Serial.println("puerta: ABIERTA");
    }
    abierta = !abierta;
    soltarMotor();
  }
  habiaAlgo = hayAlgo;
  delay(100);
}
