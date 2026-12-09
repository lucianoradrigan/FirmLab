/*
 * firmlab_deep_sleep: dormir entre mediciones y saber, al despertar, cuánto se durmió.
 *
 * Bloque firmlab-deep-sleep (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio (componente nebulaedge_power y main.c).
 *
 * QUÉ SE APAGA
 *     En deep sleep la ESP32-S3 apaga la CPU, la RAM principal y la radio; queda el RTC (unos
 *     µA en el chip; la placa entera gasta más: el regulador y los LED no duermen). Despertar
 *     es un reinicio: app_main() empieza de nuevo. Lo único que sobrevive son las variables con
 *     RTC_DATA_ATTR (8 KB de la memoria RTC) y la NVS.
 *
 * EL RELOJ NO ES EXACTO
 *     El temporizador del deep sleep corre con el oscilador RC interno (~136 kHz), que se desvía
 *     algunas décimas de porcentaje. En el banco de Nebula Edge cada ciclo se corría unos +0,2 s
 *     fijos (arrancar, validar la imagen) y unos -5,5 ms por cada segundo dormido (≈ 0,55 %).
 *     Por eso este bloque guarda en RTC la hora de entrada y el contador de ciclos, y la
 *     aplicación corrige con la hora del servidor (SNTP) si la necesita exacta.
 *
 * ANTES DE DORMIR
 *     Desmontar la microSD, despedirse del broker y apagar el Wi-Fi: si no, la FAT queda sucia y
 *     el broker publica la última voluntad ("offline") en vez de un adiós limpio.
 */
#ifndef FIRMLAB_DEEP_SLEEP_H
#define FIRMLAB_DEEP_SLEEP_H

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    FIRMLAB_WAKE_POWER_ON = 0,   /* encendido o reset: no venía de dormir */
    FIRMLAB_WAKE_TIMER,
    FIRMLAB_WAKE_GPIO,
    FIRMLAB_WAKE_OTHER,
} firmlab_wake_reason_t;

typedef struct {
    firmlab_wake_reason_t reason;
    uint32_t cycle;              /* cuántas veces despertó desde el encendido */
    int64_t slept_us;            /* cuánto duró el último sueño según el RTC (0 si no durmió) */
} firmlab_wake_info_t;

/* Llamar al principio de app_main(): dice por qué y tras cuánto despertó. */
void firmlab_deep_sleep_wake_info(firmlab_wake_info_t *info);

/* Programa despertar por tiempo (y, si gpio ≥ 0, también por ese pin en bajo, solo pines RTC:
 * GPIO 0–21 en la S3) y duerme. No vuelve. */
void firmlab_deep_sleep_for(uint64_t sleep_us, int wake_gpio);

#ifdef __cplusplus
}
#endif

#endif /* FIRMLAB_DEEP_SLEEP_H */
