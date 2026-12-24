// FOC-01: control vectorial de un motor brushless de gimbal. Todo en double y sin hardware: las mismas
// funciones sirven en cualquier placa con un timer de tres salidas.
#pragma once

#define POLE_PAIRS 7
#define BUS_V 7.4      // 2S, nominal
#define MAX_IQ 0.6     // límite de corriente, A: se elige antes del primer giro

typedef struct { double alpha, beta; } ab_t;
typedef struct { double d, q; } dq_t;
typedef struct { double a, b, c; } abc_t;
typedef struct { double kp, ki, sum, limit; } pi_ctrl_t;

ab_t clarke(double a, double b, double c);
abc_t inverse_clarke(ab_t v);
dq_t park(ab_t v, double theta);
ab_t inverse_park(dq_t v, double theta);

double pi_step(pi_ctrl_t *c, double error, double dt);
abc_t duties(dq_t v, double theta);
