/* Ejemplo mínimo del bloque firmlab-deep-sleep: despierta, cuenta y vuelve a dormir 10 s.
 * Mira en el monitor cuánto se desvía slept_us de los 10 000 000 pedidos. */
#include <stdio.h>
#include "firmlab_deep_sleep.h"

void app_main(void) {
    firmlab_wake_info_t wake;
    firmlab_deep_sleep_wake_info(&wake);
    printf("ciclo %lu, motivo %d, durmió %lld µs\n", (unsigned long)wake.cycle, wake.reason, (long long)wake.slept_us);
    /* ...medir y enviar aquí... */
    firmlab_deep_sleep_for(10ULL * 1000 * 1000, -1);
}
