// Colegio · Proyecto extra: Ventilador con velocidades
// Un motor pide mucha más corriente de la que da un pin. Por eso el pin solo le avisa a un
// «driver» (la plaquita TB6612FNG), y el driver le da al motor la energía de las pilas.
//
// Conexiones:
//   driver: VCC → 5V, GND → GND, AIN1 → pin 4, AIN2 → pin 3, PWMA → pin 5, STBY → pin 2
//   portapilas de 3 pilas AA: el negro (−) → GND, el rojo (+) → VM del driver
//   potenciómetro: una punta a 5V, la otra a GND, la pata del medio a A0
// El rojo del portapilas NUNCA toca el Arduino: ni en 5V, ni en VIN, ni en un pin. Solo el GND.

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_AIN1 = 4;      // AIN1 y AIN2 eligen hacia dónde gira
const int PIN_AIN2 = 3;
const int PIN_PWMA = 5;      // la velocidad
const int PIN_STBY = 2;      // en HIGH, el driver está despierto
const int PIN_PERILLA = A0;

const int MINIMO = 60;       // con menos que esto, un motor real zumba y no parte

void setup() {
  pinMode(PIN_AIN1, OUTPUT);
  pinMode(PIN_AIN2, OUTPUT);
  pinMode(PIN_PWMA, OUTPUT);
  pinMode(PIN_STBY, OUTPUT);
  Serial.begin(9600);

  digitalWrite(PIN_STBY, HIGH);   // despierta el driver
  digitalWrite(PIN_AIN1, HIGH);   // un sentido: AIN1 en HIGH y AIN2 en LOW
  digitalWrite(PIN_AIN2, LOW);
  Serial.println("Ventilador listo: gira la perilla");
}

void loop() {
  int perilla = analogRead(PIN_PERILLA);          // de 0 a 1023
  int fuerza = map(perilla, 0, 1023, 0, 255);     // de 0 a 255

  if (fuerza < MINIMO) {
    fuerza = 0;
    Serial.println("ventilador: apagado");
  } else {
    Serial.print("ventilador: ");
    Serial.print(map(fuerza, 0, 255, 0, 100));
    Serial.println(" %");
  }
  analogWrite(PIN_PWMA, fuerza);
  delay(200);
}
