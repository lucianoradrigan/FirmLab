// Sensor de gas MQ-2 en la ESP32-S3-DevKitC-1: AO GPIO1,
// por un divisor de 10 kohm (arriba) y 20 kohm (abajo): su salida llega a 5 V.
// Se calienta por dentro: dale 5 V y varios minutos antes de creerle. No es una alarma certificada.
#include <Arduino.h>

const uint8_t AO = 1;
const float VCC = 5.0, RL = 5000;              // la resistencia de carga de tu módulo

float sensorOhms() {
  float sum = 0;
  for (uint8_t i = 0; i < 32; i++) sum += analogReadMilliVolts(AO) / 1000.0 * 1.5;
  const float volts = max(sum / 32, 0.01f);
  return RL * (VCC - volts) / volts;           // Rs = (Vc / VRL - 1) x RL
}

float clean = 1;

void setup() {
  Serial.begin(115200);
  analogSetPinAttenuation(AO, ADC_11db);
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
