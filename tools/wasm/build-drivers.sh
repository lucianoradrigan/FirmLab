#!/bin/sh
# Los .wasm de referencia de los labs de sensores de la ESP32 (Etapa 17.5), para el perfil Lite
# (sin runner): cada bloque con su ejemplo, compilado con tools/wasm/compile.sh en la imagen
# firmlab/wasm-worker. Escribe packages/sim-core/fixtures/wasm/<bloque>.wasm y manifest.json con
# el sha256 de cada fuente: la prueba drivers.test.ts avisa si una fuente cambió y el .wasm no.
# Uso: make wasm-drivers   (o tools/wasm/build-drivers.sh desde la raíz del repo)
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
out="$root/packages/sim-core/fixtures/wasm"
image="${WASM_IMAGE:-firmlab/wasm-worker:dev}"
mkdir -p "$out"
blocks="firmlab-i2c bme688 bmi270 bmm350 fxl6408"
for b in $blocks; do
  docker run --rm --network none -u "$(id -u):$(id -g)" -v "$root:/repo:ro" -v "$out:/out" "$image" \
    sh /repo/tools/wasm/compile.sh /repo "/out/$b.wasm" "$b" /nonexistent
  chmod 644 "$out/$b.wasm"
done
# Un driver con un error a propósito (Etapa 17.5): la calibración se lee un registro corrido
# (0x8B en vez de 0x8A). Responde, mide y da números creíbles pero equivocados: la comprobación
# automática del lab debe rechazarlo (drivers.test.ts).
bug=$(mktemp -d)
trap 'rm -rf "$bug"' EXIT
sed 's/^#define REG_COEFF_1        0x8A/#define REG_COEFF_1        0x8B/' "$root/packs/blocks/bme688/bme688.c" > "$bug/bme688.c"
grep -q 'REG_COEFF_1        0x8B' "$bug/bme688.c"
chmod 755 "$bug"; chmod 644 "$bug/bme688.c"
docker run --rm --network none -u "$(id -u):$(id -g)" -v "$root:/repo:ro" -v "$out:/out" -v "$bug:/student:ro" "$image" \
  sh /repo/tools/wasm/compile.sh /repo /out/bme688-wrong-register.wasm bme688 /student
chmod 644 "$out/bme688-wrong-register.wasm"
# Etapa 18.4: los mismos drivers sin sus esperas, para las pruebas doradas de tiempos. En modo real
# fallan como en la placa (IM-V2): el BME688 lee antes de new_data (la primera lectura sale de los
# registros vacíos, después cada una es la medición anterior) y el BMI270 escribe durante su
# reinicio y no recibe ACK. En modo ideal los dos funcionan.
nowait=$(mktemp -d)
trap 'rm -rf "$bug" "$nowait"' EXIT
mkdir "$nowait/bme688" "$nowait/bmi270"
sed -e '/^        bus->delay_ms(bus->ctx, 10);$/d' \
    -e 's/^    } while (!(status \& NEW_DATA) \&\& waited < 500);$/    } while (0);/' \
    -e '/^    if (!(status \& NEW_DATA)) return SENSOR_ERR_TIMEOUT;$/d' \
    "$root/packs/blocks/bme688/bme688.c" > "$nowait/bme688/bme688.c"
grep -q '    } while (0);' "$nowait/bme688/bme688.c"
! grep -q 'SENSOR_ERR_TIMEOUT;' "$nowait/bme688/bme688.c"
sed -e '/^    bus->delay_ms(bus->ctx, 2);$/d' -e '/^    bus->delay_ms(bus->ctx, 1);/d' -e '/^    bus->delay_ms(bus->ctx, 20);$/d' \
    "$root/packs/blocks/bmi270/bmi270.c" > "$nowait/bmi270/bmi270.c"
! grep -q 'delay_ms' "$nowait/bmi270/bmi270.c"
chmod -R a+rX "$nowait"
for b in bme688 bmi270; do
  docker run --rm --network none -u "$(id -u):$(id -g)" -v "$root:/repo:ro" -v "$out:/out" -v "$nowait/$b:/student:ro" "$image" \
    sh /repo/tools/wasm/compile.sh /repo "/out/$b-no-wait.wasm" "$b" /student
  chmod 644 "$out/$b-no-wait.wasm"
done
version=$(docker run --rm "$image" sh -c 'cat /opt/wasi-sdk/VERSION 2>/dev/null | head -1 || true')
python3 -I - "$root" "$out" "$version" $blocks <<'PY'
import hashlib, json, pathlib, sys
root, out, version, *blocks = sys.argv[1:]
root = pathlib.Path(root)
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
common = sorted([*root.glob("tools/wasm/compat/**/*.[ch]"), root / "tools/wasm/compile.sh",
                 *root.glob("packs/blocks/firmlab-i2c/include/*.h")])
manifest = {"wasiSdk": version, "drivers": {}}
for b in blocks:
    d = root / "packs/blocks" / b
    files = sorted(set(common + [d / "example/main.c", d / "example/board_pins.h"]
                       + ([] if b == "firmlab-i2c" else [*d.glob("*.c"), *d.glob("include/*.h")])))
    manifest["drivers"][b] = {
        "wasm": sha(pathlib.Path(out) / f"{b}.wasm"),
        "sources": {str(f.relative_to(root)): sha(f) for f in files},
    }
manifest["wrongRegister"] = sha(pathlib.Path(out) / "bme688-wrong-register.wasm")
manifest["noWait"] = {b: sha(pathlib.Path(out) / f"{b}-no-wait.wasm") for b in ("bme688", "bmi270")}
(pathlib.Path(out) / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
PY
echo "wasm drivers: $out"
