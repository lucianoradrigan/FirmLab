#!/bin/sh
# Etapa 18.4: un driver sin sus esperas, para las pruebas doradas de tiempos. En modo real falla
# como en la placa (IM-V2): el BME688 lee antes de new_data (la primera lectura sale de los
# registros vacíos, después cada una es la medición anterior) y el BMI270 escribe durante su
# reinicio y no recibe ACK. Lo usan build-drivers.sh (WebAssembly) y, desde la Etapa 27,
# tools/qemu/compilar.py (el firmware entero en QEMU): las dos versiones son el mismo C.
# Uso: tools/wasm/no-wait.sh <bme688|bmi270> <salida.c>
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
case "$1" in
  bme688)
    sed -e '/^        bus->delay_ms(bus->ctx, 10);$/d' \
        -e 's/^    } while (!(status \& NEW_DATA) \&\& waited < 500);$/    } while (0);/' \
        -e '/^    if (!(status \& NEW_DATA)) return SENSOR_ERR_TIMEOUT;$/d' \
        "$root/packs/blocks/bme688/bme688.c" > "$2"
    grep -q '    } while (0);' "$2"
    ! grep -q 'SENSOR_ERR_TIMEOUT;' "$2"
    ;;
  bmi270)
    sed -e '/^    bus->delay_ms(bus->ctx, 2);$/d' -e '/^    bus->delay_ms(bus->ctx, 1);/d' -e '/^    bus->delay_ms(bus->ctx, 20);$/d' \
        "$root/packs/blocks/bmi270/bmi270.c" > "$2"
    ! grep -q 'delay_ms' "$2"
    ;;
  *) echo "uso: no-wait.sh <bme688|bmi270> <salida.c>" >&2; exit 2 ;;
esac
