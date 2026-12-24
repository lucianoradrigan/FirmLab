#include "foc.h"
#include <math.h>

static double clamp(double v, double lo, double hi) { return v < lo ? lo : v > hi ? hi : v; }

// Tres corrientes que suman cero son un vector en el plano: basta con dos números.
ab_t clarke(double a, double b, double c) {
    return (ab_t){ (2 * a - b - c) / 3, (b - c) / sqrt(3) };
}

abc_t inverse_clarke(ab_t v) {
    double s = sqrt(3) / 2 * v.beta;
    return (abc_t){ v.alpha, -v.alpha / 2 + s, -v.alpha / 2 - s };
}

// El mismo vector visto desde el rotor: d apunta al imán y q va a 90°. Solo q da fuerza.
dq_t park(ab_t v, double theta) {
    double c = cos(theta), s = sin(theta);
    return (dq_t){ v.alpha * c + v.beta * s, -v.alpha * s + v.beta * c };
}

ab_t inverse_park(dq_t v, double theta) {
    double c = cos(theta), s = sin(theta);
    return (ab_t){ v.d * c - v.q * s, v.d * s + v.q * c };
}

// Un PI que no acumula cuando ya está en su límite.
double pi_step(pi_ctrl_t *c, double error, double dt) {
    double sum = clamp(c->sum + c->ki * error * dt, -c->limit, c->limit);
    double out = c->kp * error + sum;
    if (fabs(out) <= c->limit || out * error < 0) c->sum = sum;
    return clamp(out, -c->limit, c->limit);
}

// De la tensión que se quiere en el rotor a los tres ciclos de trabajo, centrados en 50 %.
abc_t duties(dq_t v, double theta) {
    abc_t p = inverse_clarke(inverse_park(v, theta));
    return (abc_t){ clamp(0.5 + p.a / BUS_V, 0, 1), clamp(0.5 + p.b / BUS_V, 0, 1), clamp(0.5 + p.c / BUS_V, 0, 1) };
}
