// Colegio · Proyecto 10 (final): Barrera de estacionamiento
// Junta lo que aprendiste: el sensor de distancia mira la entrada y, cuando un auto
// espera cerca, el servo levanta la barrera. Cuando el auto se va, la baja.
//
// Conexiones:
//   HC-SR04: VCC → 5V, GND → GND, TRIG → pin 12, ECHO → pin 11
//   servo: marrón → GND, rojo → 5V, naranja (señal) → pin 9
// Con USB alcanza para el sensor y UN servo pequeño SIN CARGA (solo una barrera de cartón liviana).

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta
#include <Servo.h>

const int PIN_TRIG = 12;
const int PIN_ECHO = 11;
const int PIN_SERVO = 9;

const int ABAJO = 0;          // barrera cerrada (grados)
const int ARRIBA = 90;        // barrera abierta
const int ABRIR_CM = 20;      // un auto más cerca que esto pide pasar…
const int CERRAR_CM = 30;     // …y la barrera baja solo cuando no hay nada a menos de esto
const int ESPERA_CERRAR = 2000;   // ms con la entrada despejada antes de bajar

Servo barrera;
bool abierta = false;
unsigned long despejadoDesde = 0;   // desde cuándo (en ms) no hay nada cerca

long medirCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  long tiempo = pulseIn(PIN_ECHO, HIGH, 30000);
  if (tiempo == 0) return -1;   // sin eco: no hay nada cerca
  return tiempo / 58;
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  Serial.begin(9600);
  barrera.attach(PIN_SERVO);
  barrera.write(ABAJO);
  Serial.println("barrera lista: cerrada");
}

void loop() {
  long cm = medirCm();
  Serial.print("distancia: ");
  Serial.print(cm);
  Serial.println(" cm");

  bool autoCerca = cm >= 0 && cm < ABRIR_CM;
  bool despejado = cm < 0 || cm > CERRAR_CM;

  if (!abierta && autoCerca) {
    abierta = true;
    barrera.write(ARRIBA);
    Serial.println("barrera: ABIERTA, pase");
  }

  // Para cerrar esperamos que la entrada esté despejada un rato: así no le baja encima a un auto.
  if (!despejado) despejadoDesde = millis();
  if (abierta && millis() - despejadoDesde > ESPERA_CERRAR) {
    abierta = false;
    barrera.write(ABAJO);
    Serial.println("barrera: CERRADA");
  }
  delay(200);
}
