// Amplificador MAX98357A en la NUCLEO-G474RE: BCLK D3, LRC A2, DIN D4. Tres notas y un silencio.
// La biblioteca de Arduino no trae I2S para esta placa: se usa el SPI3 en modo I2S (RM0440).
#include <Arduino.h>
#include <pinmap.h>

const int RATE = 16000;
const float NOTES[] = {523.25, 659.25, 783.99, 0};     // do, mi, sol y silencio

// La muestra `i` de una nota, al 10 % del máximo: para un parlante pequeño ya es fuerte.
int16_t sampleOf(float hz, int i) {
  const float fade = min(1.0f, min(i, RATE / 2 - i) / 400.0f);      // sin chasquidos al empezar y terminar
  return (int16_t)(3277 * fade * sinf(2 * PI * hz * i / RATE));
}

void i2sPin(PinName pin) { pin_function(pin, STM_PIN_DATA(STM_MODE_AF_PP, GPIO_NOPULL, GPIO_AF6_SPI3)); }

void setup() {
  Serial.begin(115200);
  __HAL_RCC_SPI3_CLK_ENABLE();
  i2sPin(PB_3);                                // BCLK, en D3
  i2sPin(PA_4);                                // LRC, en A2
  i2sPin(PB_5);                                // DIN, en D4
  // 16 bits en espacios de 32: 64 relojes por muestra.
  SPI3->I2SPR = HAL_RCC_GetSysClockFreq() / 64 / RATE / 2;
  SPI3->I2SCFGR = SPI_I2SCFGR_I2SMOD | SPI_I2SCFGR_I2SCFG_1 | SPI_I2SCFGR_CHLEN;     // maestro que transmite
  SPI3->I2SCFGR |= SPI_I2SCFGR_I2SE;
  Serial.println("parlante: listo");
}

void send(int16_t v) {
  while (!(SPI3->SR & SPI_SR_TXE)) {}
  SPI3->DR = (uint16_t)v;
}

void loop() {
  for (float hz : NOTES) {
    for (int i = 0; i < RATE / 2; i++) {
      const int16_t v = sampleOf(hz, i);
      send(v);                                 // izquierdo
      send(v);                                 // derecho
    }
    Serial.println(hz > 0 ? "nota" : "silencio");
  }
}
