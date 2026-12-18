/*
 * sensor_bus.h: lo único que un driver de sensor necesita de la placa.
 *
 * Bloque firmlab-i2c (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio: la idea de un bus que recibe los pines de
 * la aplicación viene de su componente de I²C.
 *
 * POR QUÉ UNA INTERFAZ Y NO LLAMADAS A ESP-IDF
 *     Un driver de sensor solo hace tres cosas con el bus: leer registros, escribir registros y
 *     esperar. Si las pide a través de esta estructura de punteros a función, el mismo archivo
 *     .c compila en una ESP32-S3 (ESP-IDF), en un Arduino Uno (Wire) o en el computador (una
 *     prueba), sin un solo #ifdef. Eso se llama inversión de dependencias: el driver no conoce
 *     el bus; el bus se adapta al driver.
 *
 *     Este archivo es C puro: no incluye nada de ESP-IDF. firmlab_i2c.h entrega una
 *     implementación para ESP-IDF (firmlab_i2c_sensor_bus()).
 */
#ifndef SENSOR_BUS_H
#define SENSOR_BUS_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Códigos de retorno comunes a todos los drivers. 0 es éxito; los errores son negativos para
 * que `if (err < 0)` alcance. */
#define SENSOR_OK            0
#define SENSOR_ERR_BUS      -1   /* el bus no respondió (sin ACK, timeout) */
#define SENSOR_ERR_ID       -2   /* respondió alguien, pero no es el chip esperado */
#define SENSOR_ERR_NOT_READY -3  /* todavía no hay una medición nueva: no es un fallo */
#define SENSOR_ERR_ARG      -4   /* un parámetro fuera de lo que acepta el chip */
#define SENSOR_ERR_TIMEOUT  -5   /* el chip no terminó a tiempo */
#define SENSOR_ERR_INIT     -6   /* la inicialización del chip falló (por ejemplo, el BMI270) */
#define SENSOR_ERR_FULL     -7   /* firmlab-i2c: no caben más dispositivos (FIRMLAB_I2C_MAX_DEVICES) */

typedef struct sensor_bus {
    /* Lee `len` bytes a partir del registro `reg` del dispositivo de 7 bits `addr`.
     * Es la transacción de siempre: START, dirección+W, reg, START repetido, dirección+R,
     * len bytes, STOP. Devuelve SENSOR_OK o SENSOR_ERR_BUS. */
    int (*read)(void *ctx, uint8_t addr, uint8_t reg, uint8_t *data, size_t len);
    /* Escribe `len` bytes a partir del registro `reg`: START, dirección+W, reg, datos, STOP. */
    int (*write)(void *ctx, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len);
    /* Espera `ms` milisegundos (vTaskDelay en ESP-IDF, delay() en Arduino). */
    void (*delay_ms)(void *ctx, uint32_t ms);
    /* Lo que la implementación necesite (el handle del bus); el driver no lo mira. */
    void *ctx;
    /* Cuántos bytes de datos caben en una escritura, sin contar el registro: 0 = sin límite.
     * La Wire de Arduino tiene un buffer de 32 bytes (31 de datos); el driver del BMI270 parte
     * su archivo de configuración según esto. */
    size_t max_write;
} sensor_bus_t;

/* Atajos para un solo registro: la mayoría de las configuraciones son de un byte. */
static inline int sensor_bus_read_u8(const sensor_bus_t *bus, uint8_t addr, uint8_t reg, uint8_t *value) {
    return bus->read(bus->ctx, addr, reg, value, 1);
}

static inline int sensor_bus_write_u8(const sensor_bus_t *bus, uint8_t addr, uint8_t reg, uint8_t value) {
    return bus->write(bus->ctx, addr, reg, &value, 1);
}

#ifdef __cplusplus
}
#endif

#endif /* SENSOR_BUS_H */
