/* Pines de IM-V2 según el cableado del proyecto «IM-V2 sensores» (generado por FirmLab).
 * La aplicación es la única que sabe en qué placa corre: los bloques reciben estos números. */
#ifndef BOARD_PINS_H
#define BOARD_PINS_H

/* El bus I²C que comparten los sensores. Lleva pull-ups (4,7 kΩ a 3,3 V); el driver activa los
 * internos por si acaso, pero son débiles (unos 45 kΩ). */
#define BOARD_I2C_PORT  0
#define BOARD_I2C_SDA   42   /* SDA */
#define BOARD_I2C_SCL   2   /* SCL */
#define BOARD_I2C_HZ    100000

/* BME688 gas, pressure, temperature and humidity */
#define BME688_ADDR  0x76

/* BMI270 accelerometer and gyroscope */
#define BMI270_SDX  42   /* SDA */
#define BMI270_SCX  2   /* SCL */
#define BMI270_ADDR  0x68

/* BMM350 magnetometer */
#define BMM350_ADDR  0x14

#endif
