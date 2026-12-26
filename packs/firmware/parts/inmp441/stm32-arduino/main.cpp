// Micrófono INMP441 en la NUCLEO-G474RE: SCK D3, WS A2, SD D4, L/R a GND. Dice qué tan fuerte es el sonido.
// La biblioteca de Arduino no trae I2S para esta placa: se usa el SPI3 en modo I2S (RM0440).
#include <Arduino.h>
#include <pinmap.h>

// La cuenta: con 94 dB SPL entrega -26 dB de su máximo (hoja de datos, tabla 1).
float soundLevel(const int32_t *samples, int n) {
  double mean = 0, power = 0;
  for (int i = 0; i < n; i++) mean += samples[i];
  mean /= n;
  for (int i = 0; i < n; i++) power += (samples[i] - mean) * (samples[i] - mean);
  const double rms = sqrt(power / n) / 2147483648.0;
  return 20 * log10(max(rms, 1e-7) * sqrt(2.0)) + 26 + 94;
}

void i2sPin(PinName pin) { pin_function(pin, STM_PIN_DATA(STM_MODE_AF_PP, GPIO_NOPULL, GPIO_AF6_SPI3)); }

// Medio dato de 32 bits; `right` queda con el canal al que pertenece. false: no llegó a tiempo.
bool half(uint16_t &value, bool &right) {
  const uint32_t t = millis();
  while (!(SPI3->SR & SPI_SR_RXNE))
    if (millis() - t > 10) return false;
  right = SPI3->SR & SPI_SR_CHSIDE;
  value = SPI3->DR;
  return true;
}

void setup() {
  Serial.begin(115200);
  __HAL_RCC_SPI3_CLK_ENABLE();
  i2sPin(PB_3);                                // SCK, en D3
  i2sPin(PA_4);                                // WS, en A2
  i2sPin(PB_5);                                // SD, en D4
  const uint32_t half64 = HAL_RCC_GetSysClockFreq() / 64 / 16000 / 2;   // 16 kHz, 64 relojes por muestra
  SPI3->I2SPR = half64;
  SPI3->I2SCFGR = SPI_I2SCFGR_I2SMOD | SPI_I2SCFGR_I2SCFG | SPI_I2SCFGR_DATLEN_1 | SPI_I2SCFGR_CHLEN;   // maestro que recibe
  SPI3->I2SCFGR |= SPI_I2SCFGR_I2SE;
  delay(100);                                  // el micrófono tarda 85 ms en partir
  Serial.println("inmp441: listo");
}

void loop() {
  static int32_t left[512];
  int n = 0;
  (void)SPI3->DR;                              // bota lo que quedó de antes
  (void)SPI3->SR;
  while (n < 512) {
    uint16_t high, low;
    bool right, same;
    if (!half(high, right) || !half(low, same)) {
      Serial.println("error: no llegan muestras");
      delay(500);
      return;
    }
    if (!right && !same) left[n++] = (int32_t)((uint32_t)high << 16 | low);
  }
  Serial.print("sonido: ");
  Serial.print(soundLevel(left, n), 1);
  Serial.println(" dB");
}
