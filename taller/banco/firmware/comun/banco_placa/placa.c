#include "banco_placa.h"

bool placa_gpio_reservado(int g) {
    static const int reservados[] = PLACA_GPIO_RESERVADOS;
    if (g < 0 || g > PLACA_GPIO_MAX) return true;
    for (size_t i = 0; i < sizeof reservados / sizeof reservados[0]; i++)
        if (reservados[i] == g) return true;
    if (g == PLACA_I2C_SDA || g == PLACA_I2C_SCL) return true;
#ifdef PLACA_SPI_HOST
    if (g == PLACA_SPI_MOSI || g == PLACA_SPI_SCLK || g == PLACA_SPI_MISO) return true;
#ifdef PLACA_SPI_CS_TODOS
    static const int cs[] = PLACA_SPI_CS_TODOS;
    for (size_t i = 0; i < sizeof cs / sizeof cs[0]; i++)
        if (cs[i] == g) return true;   /* un CS por GPIO (los del expansor son >= PLACA_EXP_BASE) */
#endif
#endif
    return false;
}
