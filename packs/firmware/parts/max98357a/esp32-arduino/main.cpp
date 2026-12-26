// Amplificador MAX98357A en la ESP32-S3-DevKitC-1: BCLK GPIO4, LRC GPIO5, DIN GPIO6. Tres notas y un silencio.
#include <Arduino.h>
#include <ESP_I2S.h>

I2SClass i2s;

const int RATE = 16000;
const float NOTES[] = {523.25, 659.25, 783.99, 0};     // do, mi, sol y silencio

// La muestra `i` de una nota, al 10 % del máximo: para un parlante pequeño ya es fuerte.
int16_t sampleOf(float hz, int i) {
  const float fade = min(1.0f, min(i, RATE / 2 - i) / 400.0f);      // sin chasquidos al empezar y terminar
  return (int16_t)(3277 * fade * sinf(2 * PI * hz * i / RATE));
}

void setup() {
  Serial.begin(115200);
  i2s.setPins(4, 5, 6);                 // reloj, canal, datos
  if (!i2s.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO)) Serial.println("error: el I2S no parte");
  Serial.println("parlante: listo");
}

void loop() {
  for (float hz : NOTES) {
    for (int i = 0; i < RATE / 2; i++) {
      const int16_t v = sampleOf(hz, i), frame[2] = {v, v};
      i2s.write((const uint8_t *)frame, sizeof frame);    // espera si la cola está llena
    }
    Serial.println(hz > 0 ? "nota" : "silencio");
  }
}
