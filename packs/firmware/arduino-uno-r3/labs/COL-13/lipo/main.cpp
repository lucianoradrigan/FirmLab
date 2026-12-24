// Colegio · Proyecto extra: Ventilador con velocidades, con el kit LiPo del curso
// Solo con el kit completo (protección, fusible, interruptor y conector polarizado) y un adulto
// presente. La batería la carga solo el adulto.
// Un motor pide mucha más corriente de la que da un pin. Por eso el pin solo le avisa a un
// «driver» (la plaquita TB6612FNG), y el driver le da al motor la energía de la batería.
//
// Conexiones:
//   driver: VCC → 5V, GND → GND, AIN1 → pin 4, AIN2 → pin 3, PWMA → pin 5, STBY → pin 2
//   kit LiPo: el negro (−) → GND, el rojo (+) → VM del driver
//   potenciómetro: una punta a 5V, la otra a GND, la pata del medio a A0
// El rojo del kit NUNCA toca el Arduino: ni en 5V, ni en VIN, ni en un pin. Solo el GND.

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_AIN1 = 4;      // AIN1 y AIN2 eligen hacia dónde gira
const int PIN_AIN2 = 3;
const int PIN_PWMA = 5;      // la velocidad
const int PIN_STBY = 2;      // en HIGH, el driver está despierto
const int PIN_PERILLA = A0;

const int CELDAS = 3;                       // 1S, 2S o 3S: lo dice la etiqueta del pack
const float V_LLENA = CELDAS * 4.2;         // la batería recién cargada
const float V_MOTOR = 6.0;                  // lo dice la hoja de datos del motor
// El motor recibe, en promedio, la tensión de la batería por el PWM. Con este máximo no pasa de V_MOTOR.
const int MAXIMO = V_LLENA > V_MOTOR ? int(255 * V_MOTOR / V_LLENA) : 255;
const int MINIMO = int(255 * 1.1 / V_LLENA);  // con menos de 1,1 V, un motor real zumba y no parte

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
  int fuerza = map(perilla, 0, 1023, 0, MAXIMO);  // de 0 a MAXIMO

  if (fuerza < MINIMO) {
    fuerza = 0;
    Serial.println("ventilador: apagado");
  } else {
    Serial.print("ventilador: ");
    Serial.print(map(fuerza, 0, MAXIMO, 0, 100));  // el 100 % es lo que admite el motor
    Serial.println(" %");
  }
  analogWrite(PIN_PWMA, fuerza);
  delay(200);
}
