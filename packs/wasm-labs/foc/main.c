// FOC-01: un motor de gimbal que va a un ángulo y se queda ahí. Tres lazos, uno dentro de otro:
//   ángulo (1 kHz) -> velocidad (1 kHz) -> corriente (10 kHz) -> tres PWM
#include <math.h>
#include <stdio.h>
#include "firmlab_motor.h"
#include "foc.h"

#define DEG (M_PI / 180)
#define COUNT (2 * M_PI / 4096)

static motor_state_t m;

// Ida y vuelta por las cuatro transformadas: la diferencia más grande en 360 ángulos.
static double round_trip(void) {
    double worst = 0;
    for (int i = 0; i < 360; i++) {
        abc_t in = inverse_clarke((ab_t){ cos(i * 0.7), sin(i * 1.3) });
        ab_t v = inverse_park(park(clarke(in.a, in.b, in.c), i * DEG), i * DEG);
        abc_t out = inverse_clarke(v);
        worst = fmax(worst, fmax(fabs(out.a - in.a), fmax(fabs(out.b - in.b), fabs(out.c - in.c))));
    }
    return worst;
}

static void hold(double volts, double theta, double seconds) {
    int n = (int)lround(seconds / MOTOR_PERIOD_S);
    for (int i = 0; i < n; i++) {
        abc_t p = duties((dq_t){ volts, 0 }, theta);
        motor_pwm(p.a, p.b, p.c, &m);
        if (i % 100 == 99) motor_rest();
    }
}

// Alinear: con el campo quieto en theta = 0, el imán va hacia él. Lo que lee el sensor es el desfase.
// Pasa antes por 60°, por si el rotor partió justo al revés, donde el campo no lo mueve.
static double align(void) {
    hold(1.5, 60 * DEG, 0.4);
    hold(1.5, 0, 1.0);
    return m.count * COUNT * POLE_PAIRS;
}

void app_main(void) {
    printf("clarke y park, ida y vuelta: error %.1e\n", round_trip());
    double offset = align();
    printf("alineado: desfase %.1f grados electricos\n", fmod(offset / DEG, 360));

    pi_ctrl_t id = { 2.0, 4000, 0, BUS_V / 2 }, iq = id;
    pi_ctrl_t speed = { 0.03, 0.3, 0, MAX_IQ };
    double angle = m.count * COUNT, last = angle, w = 0, want = 0, shown = 1e9;
    for (long n = 1;; n++) {
        if (n % 10 == 0) {  // cada 1 ms hay una lectura nueva del AS5600
            double step = remainder(m.count * COUNT - last, 2 * M_PI);  // el camino corto: cruza el cero
            last = m.count * COUNT;
            angle += step;
            w += 0.1 * (step / 1e-3 - w);
            double target = fmin(15, fmax(-15, 12 * (m.target_deg * DEG - angle)));
            want = pi_step(&speed, target - w, 1e-3);
        }
        // Entre dos lecturas, el ángulo sigue a la velocidad estimada.
        double now = angle + w * (n % 10) * MOTOR_PERIOD_S;
        double theta = now * POLE_PAIRS - offset + m.error_deg * DEG;
        dq_t i = park(clarke(m.ia, m.ib, m.ic), theta);
        dq_t v = { pi_step(&id, 0 - i.d, MOTOR_PERIOD_S), pi_step(&iq, want - i.q, MOTOR_PERIOD_S) };
        abc_t p = duties(v, theta);
        motor_pwm(p.a, p.b, p.c, &m);

        if (n % 100 == 0) motor_rest();
        if (n % 5000 == 0 || fabs(shown - m.target_deg) > 0.1) {
            shown = m.target_deg;
            printf("pedido=%.0f angulo=%.2f rpm=%.1f id=%.3f iq=%.3f\n", m.target_deg, angle / DEG, w * 60 / (2 * M_PI), i.d, i.q);
        }
    }
}
