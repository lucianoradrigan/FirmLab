// Sensor de gas MQ-2 en la NUCLEO-G474RE: AO A0,
// por un divisor de 10 kohm (arriba) y 20 kohm (abajo): su salida llega a 5 V.
// Se calienta por dentro: dale 5 V y varios minutos antes de creerle. No es una alarma certificada.
#include <Arduino.h>

const uint8_t AO = A0;
const float VCC = 5.0, RL = 5000;              // la resistencia de carga de tu módulo

float sensorOhms() {
  float sum = 0;
  for (uint8_t i = 0; i < 32; i++) sum += analogRead(AO) * 3.3 / 1023 * 1.5;
  const float volts = max(sum / 32, 0.01f);
  return RL * (VCC - volts) / volts;           // Rs = (Vc / VRL - 1) x RL
}

float clean = 1;

void setup() {
  Serial.begin(115200);
  Serial.println("mq2: calentando");
  delay(3000);                                 // de verdad: al menos unos minutos
  clean = sensorOhms();                        // en aire limpio
  Serial.println("mq2: aire limpio medido");
}

void loop() {
  const float ratio = sensorOhms() / clean;    // 1 en aire limpio; baja cuando hay gas
  Serial.print("Rs/Raire: ");
  Serial.print(ratio, 2);
  Serial.println(ratio < 0.4 ? " GAS O HUMO" : "");
  delay(500);
}
