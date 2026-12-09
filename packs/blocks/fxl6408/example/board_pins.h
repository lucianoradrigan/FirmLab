/* El pinout de la placa en un solo archivo, como hacía board_pinout.h en Nebula Edge: la
 * aplicación es la única que sabe en qué placa corre, y se lo pasa a los bloques.
 * Valores para una ESP32-S3-DevKitC-1 con el sensor en GPIO8/GPIO9 (cámbialos a los tuyos). */
#ifndef BOARD_PINS_H
#define BOARD_PINS_H
#define BOARD_I2C_PORT  0
#define BOARD_I2C_SDA   8
#define BOARD_I2C_SCL   9
#define BOARD_I2C_HZ    100000
#endif
