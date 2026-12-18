// Colegio · Proyecto 5: Luz que se enciende sola
// Una fotorresistencia (LDR) mide la luz. Cuando oscurece, el LED se enciende solo,
// como las luces de la calle.
//
// Conexiones:
//   LDR: una pata a 5V, la otra a A0
//   resistencia de 10 kΩ: de A0 a GND   (la LDR y esta resistencia forman un «divisor»)
//   pin 13 → resistencia de 220 Ω → LED → GND

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta

const int PIN_LUZ = A0;
const int PIN_LED = 13;

// El UMBRAL es el límite entre «de día» y «de noche». Con más luz, la lectura sube.
// Mira los números en el monitor serie y ajústalo a tu sala.
const int UMBRAL = 300;

void setup() {
  pinMode(PIN_LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Midiendo la luz...");
}

void loop() {
  int luz = analogRead(PIN_LUZ);   // de 0 (oscuro total) a 1023 (mucha luz)

  Serial.print("luz: ");
  Serial.print(luz);

  if (luz < UMBRAL) {
    digitalWrite(PIN_LED, HIGH);
    Serial.println("  -> oscuro: LED encendido");
  } else {
    digitalWrite(PIN_LED, LOW);
    Serial.println("  -> hay luz: LED apagado");
  }
  delay(500);
}
