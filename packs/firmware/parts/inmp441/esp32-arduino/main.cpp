// Micrófono INMP441 en la ESP32-S3-DevKitC-1: SCK GPIO4, WS GPIO5, SD GPIO6, L/R a GND. Dice qué tan fuerte es el sonido.
#include <Arduino.h>
#include <ESP_I2S.h>

I2SClass i2s;

// La cuenta: con 94 dB SPL entrega -26 dB de su máximo (hoja de datos, tabla 1).
float soundLevel(const int32_t *samples, int n) {
  double mean = 0, power = 0;
  for (int i = 0; i < n; i++) mean += samples[i];
  mean /= n;
  for (int i = 0; i < n; i++) power += (samples[i] - mean) * (samples[i] - mean);
  const double rms = sqrt(power / n) / 2147483648.0;
  return 20 * log10(max(rms, 1e-7) * sqrt(2.0)) + 26 + 94;
}

void setup() {
  Serial.begin(115200);
  i2s.setPins(4, 5, -1, 6);            // reloj, canal, sin salida, datos
  if (!i2s.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_STEREO)) Serial.println("error: el I2S no parte");
  delay(100);                                  // el micrófono tarda 85 ms en partir
  Serial.println("inmp441: listo");
}

void loop() {
  static int32_t frames[2 * 512], left[512];
  const int n = i2s.readBytes((char *)frames, sizeof frames) / 8;
  if (n == 0) {
    Serial.println("error: no llegan muestras");
    delay(500);
    return;
  }
  for (int i = 0; i < n; i++) left[i] = frames[2 * i];      // izquierdo, derecho, izquierdo...
  Serial.print("sonido: ");
  Serial.print(soundLevel(left, n), 1);
  Serial.println(" dB");
}
