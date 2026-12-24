/*
 * firmlab_motor.h (línea T, T2d.2): el motor trifásico de la página (sim-core, systems/foc-motor.ts)
 * para el lab FOC-01. Es un modelo, no un periférico: en una placa, motor_pwm() sería el timer con sus
 * tres salidas y motor_state_t, dos lecturas del ADC y el AS5600.
 */
#pragma once
#include <stdint.h>

typedef struct {
    double ia, ib, ic;     /* corrientes de fase, A */
    double count;          /* AS5600: 0…4095, una lectura nueva cada milisegundo */
    double target_deg;     /* deslizador «Ángulo pedido» */
    double error_deg;      /* deslizador «Error de alineación», grados eléctricos */
} motor_state_t;

#define MOTOR_PERIOD_S 1e-4  /* cada motor_pwm() dura 100 µs simulados: 10 kHz */

/* Tres ciclos de trabajo (0…1), 100 µs de motor, y lo que se midió al final. */
__attribute__((import_module("firmlab"), import_name("motor")))
void motor_pwm(double a, double b, double c, motor_state_t *out);

/* Deja que la página dibuje y siga el reloj: llámala cada 10 ms simulados. */
__attribute__((import_module("firmlab"), import_name("motor_rest")))
void motor_rest(void);
