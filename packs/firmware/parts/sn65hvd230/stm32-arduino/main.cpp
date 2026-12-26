// Transceptor CAN SN65HVD230 en la NUCLEO-G474RE: TXD D14, RXD D15 (FDCAN1). 500 kbit/s; 120 ohm en cada punta del cable.
// Hacen falta dos placas: un nodo solo nunca recibe la confirmación.
// La biblioteca de Arduino no trae el CAN de esta placa: se usan sus registros (RM0440, FDCAN).
#include <Arduino.h>
#include <pinmap.h>

const uint32_t MINE = 0x102;                   // en la otra placa, 0x101
volatile uint32_t *const RAM = (volatile uint32_t *)SRAMCAN_BASE;
volatile uint32_t *const RX_BOX = RAM + 0xB0 / 4, *const TX_BOX = RAM + 0x278 / 4;     // 18 palabras cada casilla

void canPin(PinName pin) { pin_function(pin, STM_PIN_DATA(STM_MODE_AF_PP, GPIO_PULLUP, GPIO_AF9_FDCAN1)); }

void setup() {
  Serial.begin(115200);
  RCC->CCIPR = (RCC->CCIPR & ~RCC_CCIPR_FDCANSEL) | RCC_CCIPR_FDCANSEL_1;              // su reloj: PCLK1
  __HAL_RCC_FDCAN_CLK_ENABLE();
  canPin(PB_9);                                // TXD, en D14
  canPin(PB_8);                                // RXD, en D15
  FDCAN1->CCCR = FDCAN_CCCR_INIT;
  while (!(FDCAN1->CCCR & FDCAN_CCCR_INIT)) {}
  FDCAN1->CCCR |= FDCAN_CCCR_CCE;
  // 20 partes por bit: 1 de inicio, 15 antes de mirar y 4 después.
  const uint32_t divider = HAL_RCC_GetPCLK1Freq() / (500000UL * 20);
  FDCAN1->NBTP = 3UL << FDCAN_NBTP_NSJW_Pos | (divider - 1) << FDCAN_NBTP_NBRP_Pos | 14UL << FDCAN_NBTP_NTSEG1_Pos | 3UL << FDCAN_NBTP_NTSEG2_Pos;
  FDCAN1->RXGFC = 0;                           // todo lo que llega, a la fila 0
  FDCAN1->CCCR &= ~FDCAN_CCCR_INIT;
  Serial.println("can: listo");
}

void send(uint8_t value) {
  const uint32_t box = (FDCAN1->TXFQS & FDCAN_TXFQS_TFQPI) >> FDCAN_TXFQS_TFQPI_Pos;
  volatile uint32_t *const t = TX_BOX + 18 * box;
  t[0] = MINE << 18;                           // identificador de 11 bits
  t[1] = 1UL << 16;                            // un byte
  t[2] = value;
  FDCAN1->TXBAR = 1UL << box;
}

void loop() {
  static uint32_t next = 0;
  static uint8_t count = 0;
  while (FDCAN1->RXF0S & FDCAN_RXF0S_F0FL) {
    const uint32_t box = (FDCAN1->RXF0S & FDCAN_RXF0S_F0GI) >> FDCAN_RXF0S_F0GI_Pos;
    volatile uint32_t *const r = RX_BOX + 18 * box;
    Serial.print("llega ");
    Serial.print(r[0] >> 18 & 0x7FF, HEX);
    Serial.print(": ");
    Serial.println(r[2] & 0xFF, HEX);
    FDCAN1->RXF0A = box;                       // leído: esa casilla queda libre
  }
  if ((int32_t)(millis() - next) < 0) return;
  next = millis() + 1000;
  if (FDCAN1->PSR & FDCAN_PSR_BO) {            // demasiados errores: se retiró solo
    Serial.println("error: fuera del bus. Revisa los cables, los 120 ohm y la otra placa");
    FDCAN1->CCCR &= ~FDCAN_CCCR_INIT;          // vuelve a intentar
  } else if (FDCAN1->TXFQS & FDCAN_TXFQS_TFQF) Serial.println("nadie confirma");
  else send(count++);
}
