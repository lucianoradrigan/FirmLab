// STA-07: two CAN controllers on one bus (NUCLEO-G474RE with STM32duino and ST's HAL). FDCAN1 is the brake: it
// sends 0x120, a reading, and 0x300, a message for the panel. FDCAN2 listens. Its filter lets through only the
// identifiers it wants, so the program never spends time on the others.
//
// On the table each controller needs its own 3.3 V transceiver (never a GPIO on the pair), 120 ohm at both ends:
//   FDCAN1  PA12 = TX, PA11 = RX        FDCAN2  PB13 = TX, PB12 = RX
#include <Arduino.h>

const uint32_t FILTER_ID = 0x120;     // the identifier FDCAN2 wants
const uint32_t FILTER_MASK = 0x7F0;   // a 1 is a bit that must match; a 0, a bit that does not matter
const unsigned long PERIOD_MS = 500;

FDCAN_HandleTypeDef brake, dash;
volatile uint32_t interrupts = 0;     // reception interrupts: none for a frame the filter drops
uint32_t sent = 0, received = 0;
uint8_t counter = 0;

extern "C" void HAL_FDCAN_MspInit(FDCAN_HandleTypeDef *can) {
  __HAL_RCC_FDCAN_CONFIG(RCC_FDCANCLKSOURCE_PCLK1);
  __HAL_RCC_FDCAN_CLK_ENABLE();
  __HAL_RCC_GPIOA_CLK_ENABLE();
  __HAL_RCC_GPIOB_CLK_ENABLE();
  GPIO_InitTypeDef pin = {};
  pin.Mode = GPIO_MODE_AF_PP;
  pin.Alternate = GPIO_AF9_FDCAN1;    // AF9 for both
  const bool first = can->Instance == FDCAN1;
  pin.Pin = first ? GPIO_PIN_11 | GPIO_PIN_12 : GPIO_PIN_12 | GPIO_PIN_13;
  HAL_GPIO_Init(first ? GPIOA : GPIOB, &pin);
}

extern "C" void FDCAN2_IT0_IRQHandler(void) { HAL_FDCAN_IRQHandler(&dash); }
extern "C" void HAL_FDCAN_RxFifo0Callback(FDCAN_HandleTypeDef *, uint32_t) { interrupts++; }

// 500 kbit/s from PCLK1 at 170 MHz: 170 / 20 = 8.5 MHz, and 1 + 14 + 2 = 17 quanta in each bit.
bool startCan(FDCAN_HandleTypeDef &can, FDCAN_GlobalTypeDef *which) {
  can.Instance = which;
  can.Init.ClockDivider = FDCAN_CLOCK_DIV1;
  can.Init.FrameFormat = FDCAN_FRAME_CLASSIC;
  can.Init.Mode = FDCAN_MODE_NORMAL;
  can.Init.AutoRetransmission = ENABLE;
  can.Init.NominalPrescaler = 20;
  can.Init.NominalSyncJumpWidth = 2;
  can.Init.NominalTimeSeg1 = 14;
  can.Init.NominalTimeSeg2 = 2;
  can.Init.DataPrescaler = 1;         // CAN FD only: not used here
  can.Init.DataSyncJumpWidth = 1;
  can.Init.DataTimeSeg1 = 1;
  can.Init.DataTimeSeg2 = 1;
  can.Init.StdFiltersNbr = 1;
  can.Init.TxFifoQueueMode = FDCAN_TX_FIFO_OPERATION;
  if (HAL_FDCAN_Init(&can) != HAL_OK) return false;

  FDCAN_FilterTypeDef filter = {};
  filter.IdType = FDCAN_STANDARD_ID;
  filter.FilterType = FDCAN_FILTER_MASK;
  filter.FilterConfig = FDCAN_FILTER_TO_RXFIFO0;
  filter.FilterID1 = FILTER_ID;
  filter.FilterID2 = FILTER_MASK;
  if (HAL_FDCAN_ConfigFilter(&can, &filter) != HAL_OK) return false;
  // What matches no filter is thrown away; the default would accept it.
  if (HAL_FDCAN_ConfigGlobalFilter(&can, FDCAN_REJECT, FDCAN_REJECT, FDCAN_REJECT_REMOTE, FDCAN_REJECT_REMOTE) != HAL_OK) return false;
  return HAL_FDCAN_Start(&can) == HAL_OK;
}

void send(uint32_t id, uint8_t value) {
  FDCAN_TxHeaderTypeDef header = {};
  header.Identifier = id;
  header.IdType = FDCAN_STANDARD_ID;
  header.TxFrameType = FDCAN_DATA_FRAME;
  header.DataLength = FDCAN_DLC_BYTES_1;
  header.FDFormat = FDCAN_CLASSIC_CAN;
  if (HAL_FDCAN_AddMessageToTxFifoQ(&brake, &header, &value) == HAL_OK) sent++;
  else Serial.println("cola llena: nadie confirma las tramas");
}

void setup() {
  Serial.begin(115200);
  const bool ok = startCan(brake, FDCAN1) && startCan(dash, FDCAN2);
  HAL_FDCAN_ActivateNotification(&dash, FDCAN_IT_RX_FIFO0_NEW_MESSAGE, 0);
  HAL_NVIC_EnableIRQ(FDCAN2_IT0_IRQn);
  Serial.println(ok ? "CAN listo a 500 kbit/s" : "CAN no parte");
}

void loop() {
  send(0x120, counter);
  send(0x300, counter);
  counter++;
  delay(PERIOD_MS);
  while (HAL_FDCAN_GetRxFifoFillLevel(&dash, FDCAN_RX_FIFO0) > 0) {
    FDCAN_RxHeaderTypeDef header;
    uint8_t data[8];
    if (HAL_FDCAN_GetRxMessage(&dash, FDCAN_RX_FIFO0, &header, data) != HAL_OK) break;
    received++;
    Serial.print("llega 0x");
    Serial.print(header.Identifier, HEX);
    Serial.print(" dato ");
    Serial.println(data[0]);
  }
  Serial.print("enviadas ");
  Serial.print(sent);
  Serial.print(" recibidas ");
  Serial.print(received);
  Serial.print(" interrupciones ");
  Serial.println(interrupts);
}
