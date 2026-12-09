"""Arma el proyecto PlatformIO que compila un bloque ESP-IDF de packs/blocks (Etapa 16.2).

Uso (dentro de la imagen de compilación, ver build-esp32.sh):
    python3 -I esp32_project.py <repo> <block-id> <carpeta-del-proyecto>

El bloque y los bloques de los que depende (`blocks` de su block.json) entran como bibliotecas
de PlatformIO (`lib_extra_dirs` = packs/blocks): su raíz es el código y `include/` los headers;
PlatformIO deja fuera `example/` y `test/` por defecto. El ejemplo del bloque es el programa: se
copia a src/ con un shim.cpp que llama a su app_main() desde setup(), porque Arduino-ESP32 ya
define app_main(). Es la misma toolchain que usa el runner para los labs de la ESP32-S3:
pioarduino 55.03.312-1 = Arduino-ESP32 3.3.12 sobre ESP-IDF 5.5.5.
"""
import json
import shutil
import sys
from pathlib import Path

PLATFORM = "https://github.com/pioarduino/platform-espressif32/releases/download/55.03.312-1/platform-espressif32.zip"

SHIM = """// Arduino-ESP32 define app_main() y llama a setup(): el ejemplo del bloque, escrito para
// ESP-IDF, se renombra a example_app_main() con un #define al principio de su archivo.
#include <Arduino.h>
extern "C" void example_app_main(void);
void setup() { example_app_main(); }
void loop() { delay(1000); }
"""


def deps(blocks: Path, block_id: str, seen: list[str]) -> list[str]:
    if block_id in seen:
        return seen
    meta = json.loads((blocks / block_id / "block.json").read_text(encoding="utf-8"))
    for dep in meta["blocks"]:
        deps(blocks, dep, seen)
    seen.append(block_id)
    return seen


def main() -> None:
    repo, block_id, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    blocks = repo / "packs" / "blocks"
    meta = json.loads((blocks / block_id / "block.json").read_text(encoding="utf-8"))
    if meta["language"] != "c-esp-idf":
        raise SystemExit(f"{block_id}: no es un bloque ESP-IDF")
    example = blocks / block_id / meta["example"]
    src = out / "src"
    if src.exists():
        shutil.rmtree(src)
    src.mkdir(parents=True)
    for f in example.parent.iterdir():
        if not f.is_file():
            continue
        if f.suffix == ".c":
            # Solo el ejemplo cambia de nombre su app_main(); #line deja los avisos en su línea.
            text = f.read_text(encoding="utf-8")
            (src / f.name).write_text(f'#define app_main example_app_main\n#line 1 "{f.name}"\n{text}', encoding="utf-8")
        else:
            shutil.copy2(f, src / f.name)
    (src / "shim.cpp").write_text(SHIM, encoding="utf-8")
    libs: list[str] = []
    for extra in meta.get("exampleBlocks", []):
        deps(blocks, extra, libs)
    deps(blocks, block_id, libs)
    (out / "platformio.ini").write_text(
        "\n".join(
            [
                "; Generado por tools/blocks/esp32_project.py: no editar.",
                "[platformio]",
                "default_envs = esp32s3",
                "",
                "[env:esp32s3]",
                f"platform = {PLATFORM}",
                "board = esp32-s3-devkitc1-n16r8",
                "framework = arduino",
                f"lib_extra_dirs = {blocks}",
                "lib_deps = " + ", ".join(libs),
                "lib_ldf_mode = chain",
                "build_flags = -Wall -Wextra -Wno-unused-parameter",
                "",
            ]
        ),
        encoding="utf-8",
    )
    print(" ".join(libs))


if __name__ == "__main__":
    main()
