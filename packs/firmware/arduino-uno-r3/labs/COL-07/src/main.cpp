// Colegio · Proyecto 7: Brazo que gira
// Un servomotor es un motor que va a la posición que le pides: de 0 a 180 grados.
// Este brazo saluda: va a 0°, a 90° y a 180°, y vuelve.
//
// Conexiones del servo (3 cables):
//   marrón o negro → GND
//   rojo → 5V
//   naranja o amarillo (señal) → pin 9
// Con el cable USB alcanza para UN servo pequeño (tipo SG90) SIN CARGA: que mueva solo su brazo
// de plástico. Si lo frenas o le cuelgas peso pide más corriente de la que da el USB.

#include <Arduino.h>  // en el IDE de Arduino esta línea no hace falta
#include <Servo.h>    // la librería que sabe mandar la señal al servo

const int PIN_SERVO = 9;
Servo brazo;          // nuestro servo se llama «brazo»

// Mueve el brazo a un ángulo y lo cuenta en el monitor serie.
void moverA(int angulo) {
  brazo.write(angulo);
  Serial.print("brazo: ");
  Serial.print(angulo);
  Serial.println(" grados");
  delay(1000);        // le damos tiempo para llegar
}

void setup() {
  Serial.begin(9600);
  brazo.attach(PIN_SERVO);   // conecta el servo al pin 9
  Serial.println("Brazo listo");
}

void loop() {
  moverA(0);
  moverA(90);
  moverA(180);
  moverA(90);
}
