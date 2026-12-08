/* Application module for CubeG4 HAL1-generated project. */
#include "main.h"
#include "app_can.h"
extern FDCAN_HandleTypeDef hfdcan1;

HAL_StatusTypeDef app_can_start(void) {
    // TX only in this lab: reject incoming application frames.
    HAL_StatusTypeDef s = HAL_FDCAN_ConfigGlobalFilter(
        &hfdcan1, FDCAN_REJECT, FDCAN_REJECT,
        FDCAN_REJECT_REMOTE, FDCAN_REJECT_REMOTE);
    if (s != HAL_OK) return s;
    return HAL_FDCAN_Start(&hfdcan1);
}
HAL_StatusTypeDef app_can_send(uint16_t code) {
    FDCAN_TxHeaderTypeDef h = {0};
    h.Identifier = 0x123;
    h.IdType = FDCAN_STANDARD_ID;
    h.TxFrameType = FDCAN_DATA_FRAME;
    h.DataLength = FDCAN_DLC_BYTES_2;
    h.ErrorStateIndicator = FDCAN_ESI_ACTIVE;
    h.BitRateSwitch = FDCAN_BRS_OFF;
    h.FDFormat = FDCAN_CLASSIC_CAN;
    h.TxEventFifoControl = FDCAN_NO_TX_EVENTS;
    uint8_t d[2] = {(uint8_t)code, (uint8_t)(code >> 8)};
    if (HAL_FDCAN_GetTxFifoFreeLevel(&hfdcan1) == 0)
        return HAL_BUSY;
    return HAL_FDCAN_AddMessageToTxFifoQ(&hfdcan1, &h, d);
}
