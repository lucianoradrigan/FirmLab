// Colegio · Proyecto 10 · Solución del desafío (solo para docentes): contador de autos y luces.
// LED verde (pin 7) con la barrera abierta, LED rojo (pin 6) con la barrera cerrada.
#include <Arduino.h>
#include <Servo.h>

const int PIN_TRIG = 12, PIN_ECHO = 11, PIN_SERVO = 9, LED_VERDE = 7, LED_ROJO = 6;
const int ABRIR_CM = 20, CERRAR_CM = 30, ESPERA_CERRAR = 2000;

Servo barrera;
bool abierta = false;
unsigned long despejadoDesde = 0;
int autos = 0;

long medirCm() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  long tiempo = pulseIn(PIN_ECHO, HIGH, 30000);
  if (tiempo == 0) return -1;
  return tiempo / 58;
}

void luces() {
  digitalWrite(LED_VERDE, abierta ? HIGH : LOW);
  digitalWrite(LED_ROJO, abierta ? LOW : HIGH);
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  pinMode(LED_VERDE, OUTPUT);
  pinMode(LED_ROJO, OUTPUT);
  Serial.begin(9600);
  barrera.attach(PIN_SERVO);
  barrera.write(0);
  luces();
}

void loop() {
  long cm = medirCm();
  bool autoCerca = cm >= 0 && cm < ABRIR_CM;
  bool despejado = cm < 0 || cm > CERRAR_CM;
  if (!abierta && autoCerca) {
    abierta = true;
    autos = autos + 1;
    barrera.write(90);
    luces();
    Serial.print("pasa el auto numero ");
    Serial.println(autos);
  }
  if (!despejado) despejadoDesde = millis();
  if (abierta && millis() - despejadoDesde > ESPERA_CERRAR) {
    abierta = false;
    barrera.write(0);
    luces();
    Serial.println("barrera: CERRADA");
  }
  delay(200);
}
