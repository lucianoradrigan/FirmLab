// Colegio · Ventilador · Solución del desafío (solo para docentes): parte de a poco, y un botón
// en el pin 7 (a GND, con INPUT_PULLUP) invierte el giro después de frenar.
#include <Arduino.h>

const int PIN_AIN1 = 4, PIN_AIN2 = 3, PIN_PWMA = 5, PIN_STBY = 2, PIN_PERILLA = A0, PIN_BOTON = 7;
int fuerza = 0;            // la que lleva el motor ahora
bool adelante = true;
int antes = HIGH;

void sentido() {
  digitalWrite(PIN_AIN1, adelante ? HIGH : LOW);
  digitalWrite(PIN_AIN2, adelante ? LOW : HIGH);
}

// Acerca la fuerza a la que se pide, de a poco.
void acercar(int meta) {
  if (fuerza < meta) fuerza = min(fuerza + 5, meta);
  if (fuerza > meta) fuerza = max(fuerza - 5, meta);
  analogWrite(PIN_PWMA, fuerza);
}

void setup() {
  pinMode(PIN_AIN1, OUTPUT);
  pinMode(PIN_AIN2, OUTPUT);
  pinMode(PIN_PWMA, OUTPUT);
  pinMode(PIN_STBY, OUTPUT);
  pinMode(PIN_BOTON, INPUT_PULLUP);
  Serial.begin(9600);
  digitalWrite(PIN_STBY, HIGH);
  sentido();
}

void loop() {
  int ahora = digitalRead(PIN_BOTON);
  if (antes == HIGH && ahora == LOW) {
    while (fuerza > 0) {   // primero frena: invertir a toda velocidad exige mucha corriente
      acercar(0);
      delay(20);
    }
    adelante = !adelante;
    sentido();
    Serial.println(adelante ? "sentido: adelante" : "sentido: atras");
  }
  antes = ahora;
  acercar(map(analogRead(PIN_PERILLA), 0, 1023, 0, 255));
  delay(20);
}
