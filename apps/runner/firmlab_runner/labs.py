"""Qué labs se pueden compilar, qué archivos puede cambiar el alumno y cómo se arma cada trabajo.

Tres familias:

- **esp-labs** (ESP32-S3, Arduino sobre PlatformIO): cada lab de upstream/esp-labs/labs.json
  marcado `buildable`. El trabajo copia common.ini, el kit y el lab con la misma estructura que el
  monorepo, y comparte con todos los labs las librerías y la caché de compilación (.pio/), así
  que una compilación que solo cambia main.cpp tarda segundos.
- **handbook-fw** (NUCLEO-G474RE, HAL de ST): los labs ST-2x del handbook de firmware que entran
  en el proyecto tipo CubeMX de packs/firmware/nucleo-g474re (src/main.c llama a la función del
  lab). El C del lab va en src/lab/lab.c.
- **uno-labs** (Arduino Uno R3, núcleo Arduino AVR, Etapa 11.1): los labs UNO-0x de
  packs/firmware/arduino-uno-r3/labs/. El main.cpp del lab va en src/; el resultado es un .hex
  que el navegador corre en avr8js (no hay emulación en el servidor).
- **framework-labs** (Etapa 22): las variantes de framework de los labs base, Arduino-ESP32 en la
  DevKitC-1 y la IM-V2 (packs/firmware/esp32-arduino) y STM32duino en la NUCLEO
  (packs/firmware/nucleo-g474re-arduino). El main.cpp del lab, y los archivos de bloques que pida
  su lab.json, van a src/; se corre `pio run -e <entorno de la placa>`.
- **wasm-labs** (ESP32-S3, Etapa 17.5): los labs de sensores SEN-0x, con el bloque y su ejemplo.
  wasi-sdk (imagen firmlab/wasm-worker) compila el driver, el código del alumno y la capa de
  tools/wasm/compat a un .wasm que el navegador corre contra los modelos de sim-core: no se
  emula la ESP32. El alumno puede cambiar el ejemplo y el driver; el script es el del repo.
- **sensor-labs** (ESP32-S3, Etapa 27): los mismos SEN-0x y los mismos archivos, compilados para
  el chip con Arduino-ESP32 3.3.12 (ESP-IDF 5.5.5), como `make blocks-build`: el ejemplo es el
  programa (un shim.cpp llama a su app_main desde setup()) y los bloques de los que depende van
  a lib/. El firmware corre entero en QEMU con el I²C del parche edu y los sensores de sim-core.
  La web elige esta familia pidiendo el formato "bin" (sin formato, el SEN-0x es el de WebAssembly).

El alumno solo manda fuentes: nunca platformio.ini ni scripts, así que compilar no ejecuta nada suyo.
"""
from __future__ import annotations

import json
import os
import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path

from . import settings

#: Etapa 20.4: el id con que se compila un proyecto generado, en cada placa que lo admite.
PROJECT_LAB = "PROYECTO"
SOURCE_NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}\.(?:c|cpp|h|hpp)$")
# Los labs ST-2x que corren en Renode (Etapa 6: ST-21, ST-26; Etapa 11.3: ST-22 con el ADC,
# ST-25 con I2C1 y un BME280 virtual). ST-23 (ADC + DMA) y ST-24 (DAC + DMA) no: ver
# docs/emulacion.md.
ST_LABS = {
    "ST-21": {"entry": "pwm_demo", "title": "PWM with TIM3"},
    "ST-22": {"entry": "adc_demo", "title": "ADC calibration and polling"},
    "ST-25": {"entry": "bme_id_demo", "title": "I2C sensor identification"},
    "ST-26": {"entry": "uart_demo", "title": "Interrupt-driven UART"},
}


# Etapa 17.5: los labs de sensores de la ESP32 que corren como WebAssembly, con su bloque.
WASM_LABS = {
    "SEN-01": "firmlab-i2c",
    "SEN-02": "bme688",
    "SEN-03": "bmi270",
    "SEN-04": "bmm350",
    "SEN-05": "fxl6408",
}
#: C3.5: los que solo corren en QEMU, por SPI con DMA: el motor de WebAssembly no tiene ese bus.
QEMU_ONLY_LABS = {"SEN-06": "firmlab-sdcard"}
#: Línea T, T2d.2: un algoritmo en C contra un motor modelado en la página; no es un bloque de la
#: ESP32 ni corre en QEMU.
ALGORITHM_LABS = {"FOC-01": ("foc", "Field-oriented control in C")}


# Etapa 22: los packs de variantes de framework -> la placa y su entorno de PlatformIO.
FRAMEWORK_PACKS = {
    "esp32-arduino": {"esp32-s3-devkitc1": "devkitc1", "im-v2": "im_v2"},
    "nucleo-g474re-arduino": {"nucleo-g474re": "nucleo_g474re"},
}
#: Línea T, T2.7: las placas ESP32-S3 que corren su proyecto generado, con su entorno.
#: Línea P, P4.2: el módulo WROOM-1 suelto es el de la DevKitC: mismo entorno.
PROJECT_ESP32 = {**FRAMEWORK_PACKS["esp32-arduino"], "esp32-s3-wroom-1": "devkitc1"}


#: Línea P, P7.2: las librerías de Arduino de la imagen de compilación (infra/docker/arduino-libs). PlatformIO
#: compila solo las que el programa incluye; una imagen anterior no tiene la carpeta, y ahí no se encuentran.
ARDUINO_LIBS = "/opt/firmlab/arduino-libs"
ARDUINO_LIB_FAMILIES = frozenset({"projects", "uno-labs", "framework-labs"})


class LabError(ValueError):
    """Un pedido que no se puede compilar; el texto es el código que ve la web."""


@dataclass(frozen=True)
class Lab:
    board: str
    id: str
    title: str
    family: str
    #: Archivos que el alumno puede cambiar, con su contenido original.
    files: dict[str, str] = field(default_factory=dict)
    #: Para esp-labs y framework-labs: el env de PlatformIO; para handbook-fw: la función del lab.
    target: str = ""
    #: framework-labs: la carpeta del pack (packs/firmware/<pack>).
    pack: str = ""

    @property
    def format(self) -> str:
        if self.family == "projects":
            return "hex" if self.board == "arduino-uno-r3" else "bin" if self.pack else "elf"
        if self.family == "framework-labs":
            return "elf" if self.board == "nucleo-g474re" else "bin"
        return {"esp-labs": "bin", "uno-labs": "hex", "wasm-labs": "wasm", "sensor-labs": "bin"}.get(self.family, "elf")


def _esp_labs_root() -> Path:
    return settings.REPO / "upstream" / "esp-labs"


def _handbook_labs() -> Path:
    return settings.REPO / "packs" / "courses" / "firmware-v9" / "source" / "lab_projects" / "09_expanded"


def _uno_project() -> Path:
    return settings.REPO / "packs" / "firmware" / "arduino-uno-r3"


def _uno_libraries(project: Path) -> None:
    """Etapa 24: las librerías propias del Uno (Servo y Keypad, packs/firmware/arduino-uno-r3/lib),
    que el núcleo AVR no trae. PlatformIO compila solo las que el sketch incluye."""
    lib = _uno_project() / "lib"
    if lib.is_dir():
        shutil.copytree(lib, project / "lib", ignore=shutil.ignore_patterns("*.md"))


def _uno_labs() -> list[Lab]:
    out = []
    labs_dir = _uno_project() / "labs"
    for lab in sorted(labs_dir.iterdir()) if labs_dir.is_dir() else []:
        main = lab / "src" / "main.cpp"
        if not main.is_file():
            continue
        readme = lab / "README.md"
        title = readme.read_text(encoding="utf-8").splitlines()[0].lstrip("# ").strip() if readme.is_file() else lab.name
        out.append(Lab("arduino-uno-r3", lab.name, title, "uno-labs", {"main.cpp": main.read_text(encoding="utf-8")}, "uno"))
    return out


def _block_files(lab_dir: Path) -> dict[str, str]:
    """Los archivos de bloques que pide labs/<id>/lab.json, por su nombre plano (src/<nombre>)."""
    meta_path = lab_dir / "lab.json"
    if not meta_path.is_file():
        return {}
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    out = {}
    for block, files in meta.get("blockFiles", {}).items():
        for rel in files:
            path = settings.REPO / "packs" / "blocks" / block / rel
            out[Path(rel).name] = path.read_text(encoding="utf-8")
    return out


def _framework_labs() -> list[Lab]:
    """Etapa 22: cada lab de un pack de variantes, una vez por placa de ese pack."""
    out = []
    for pack, boards in FRAMEWORK_PACKS.items():
        labs_dir = settings.REPO / "packs" / "firmware" / pack / "labs"
        for lab in sorted(labs_dir.iterdir()) if labs_dir.is_dir() else []:
            main = lab / "src" / "main.cpp"
            if not main.is_file():
                continue
            readme = lab / "README.md"
            title = readme.read_text(encoding="utf-8").splitlines()[0].lstrip("# ").strip() if readme.is_file() else lab.name
            files = {"main.cpp": main.read_text(encoding="utf-8"), **_block_files(lab)}
            for board, env in boards.items():
                out.append(Lab(board, lab.name, title, "framework-labs", files, env, pack))
    return out


def _wasm_labs() -> list[Lab]:
    """Los labs SEN-0x: el ejemplo del bloque como main.c, y (salvo firmlab-i2c, cuya capa es
    tools/wasm/compat) las fuentes y cabeceras del driver."""
    return _block_labs(WASM_LABS, "wasm-labs")


def _block_labs(labs: dict[str, str], family: str) -> list[Lab]:
    out = []
    for lab_id, block in labs.items():
        root = settings.REPO / "packs" / "blocks" / block
        main = root / "example" / "main.c"
        if not main.is_file():
            continue
        files = {"main.c": main.read_text(encoding="utf-8")}
        if block != "firmlab-i2c":
            for p in sorted([*root.glob("*.c"), *(root / "include").glob("*.h")]):
                files[p.name] = p.read_text(encoding="utf-8")
        meta = json.loads((root / "block.json").read_text(encoding="utf-8"))
        out.append(Lab("esp32-s3-devkitc1", lab_id, meta["name"]["en"], family, files, block))
    return out


def _algorithm_labs() -> list[Lab]:
    out = []
    for lab_id, (folder, title) in ALGORITHM_LABS.items():
        sources = sorted((settings.REPO / "packs" / "wasm-labs" / folder).glob("*.[ch]"))
        if sources:
            files = {p.name: p.read_text(encoding="utf-8") for p in sources}
            out.append(Lab("esp32-s3-devkitc1", lab_id, title, "wasm-labs", files, folder))
    return out


# Etapa 27: la misma plataforma y placa que tools/blocks/esp32_project.py (make blocks-build).
SENSOR_PLATFORM = "https://github.com/pioarduino/platform-espressif32/releases/download/55.03.312-1/platform-espressif32.zip"
SENSOR_SHIM = """// Arduino-ESP32 define app_main() y llama a setup(): el ejemplo del bloque, escrito para
// ESP-IDF, se renombra a example_app_main() con un #define al principio de su archivo.
#include <Arduino.h>
extern "C" void example_app_main(void);
void setup() { example_app_main(); }
void loop() { delay(1000); }
"""


def _sensor_labs() -> list[Lab]:
    """Etapa 27: los SEN-0x para QEMU, con los mismos archivos del alumno que en WebAssembly."""
    return _block_labs({**WASM_LABS, **QEMU_ONLY_LABS}, "sensor-labs")


def _block_deps(block_id: str, seen: list[str]) -> list[str]:
    """El bloque y los bloques de los que depende (`blocks` de su block.json), dependencias primero."""
    if block_id in seen:
        return seen
    meta = json.loads((settings.REPO / "packs" / "blocks" / block_id / "block.json").read_text(encoding="utf-8"))
    for dep in meta["blocks"]:
        _block_deps(dep, seen)
    seen.append(block_id)
    return seen


def _prepare_sensor_lab(lab: Lab, files: dict[str, str], job: Path) -> Path:
    """El proyecto de un SEN-0x para la ESP32-S3: el código del alumno en src/ y los bloques que
    no son suyos en lib/ (sin example/ ni test/), como lo arma tools/blocks/esp32_project.py."""
    blocks = settings.REPO / "packs" / "blocks"
    block = lab.target
    meta = json.loads((blocks / block / "block.json").read_text(encoding="utf-8"))
    project = job / "project"
    src = project / "src"
    src.mkdir(parents=True)
    for name, text in {**lab.files, **files}.items():
        if name == "main.c":
            # Solo el ejemplo cambia de nombre su app_main(); #line deja los avisos en su línea.
            text = f'#define app_main example_app_main\n#line 1 "main.c"\n{text}'
        (src / name).write_text(text, encoding="utf-8")
    example = (blocks / block / meta["example"]).parent
    for f in example.iterdir():
        if f.is_file() and f.suffix == ".h" and f.name not in files:
            shutil.copy2(f, src / f.name)  # board_pins.h: los pines de la placa, no del alumno
    (src / "shim.cpp").write_text(SENSOR_SHIM, encoding="utf-8")
    libs: list[str] = []
    for extra in meta.get("exampleBlocks", []):
        _block_deps(extra, libs)
    _block_deps(block, libs)
    if block != "firmlab-i2c":
        libs.remove(block)  # el driver del bloque es el del alumno (src/)
    for dep in libs:
        shutil.copytree(blocks / dep, project / "lib" / dep, ignore=shutil.ignore_patterns("example", "test", "*.md", "block.json"))
    (project / "platformio.ini").write_text(
        "\n".join(
            [
                "; Generado por el runner (Etapa 27, familia sensor-labs): no editar.",
                "[env:esp32s3]",
                f"platform = {SENSOR_PLATFORM}",
                "board = esp32-s3-devkitc1-n16r8",
                "framework = arduino",
                "lib_deps = " + ", ".join(libs),
                "lib_ldf_mode = chain",
                "build_flags = -Wall -Wextra -Wno-unused-parameter",
                "",
            ]
        ),
        encoding="utf-8",
    )
    return project


def _esp_lab(entry: dict) -> Lab | None:
    root = _esp_labs_root()
    src = root / entry["path"] / "src"
    envs = entry.get("envs") or []
    if not entry.get("buildable") or not envs or not src.is_dir():
        return None
    files = {
        p.name: p.read_text(encoding="utf-8")
        for p in sorted(src.iterdir())
        if p.is_file() and SOURCE_NAME.match(p.name)
    }
    return Lab("esp32-s3-devkitc1", entry["id"], entry["title"], "esp-labs", files, envs[0]["name"])


def catalogue() -> list[Lab]:
    labs: list[Lab] = []
    index = _esp_labs_root() / "labs.json"
    if index.is_file():
        for track in json.loads(index.read_text(encoding="utf-8")).get("tracks", []):
            for entry in track.get("labs", []):
                lab = _esp_lab(entry)
                if lab:
                    labs.append(lab)
    for lab_id, info in ST_LABS.items():
        main = _handbook_labs() / lab_id / "main.c"
        if main.is_file():
            files = {"main.c": main.read_text(encoding="utf-8")}
            labs.append(Lab("nucleo-g474re", lab_id, info["title"], "handbook-fw", files, info["entry"]))
    labs.extend(_uno_labs())
    labs.extend(_wasm_labs())
    labs.extend(_algorithm_labs())
    labs.extend(_sensor_labs())
    labs.extend(_framework_labs())
    # Etapa 20.4: los proyectos que genera FirmLab (domain/codegen), con la misma plantilla que
    # los labs de cada placa. No traen archivos: el alumno manda los suyos (los generados).
    labs.append(Lab("arduino-uno-r3", PROJECT_LAB, "Proyecto generado", "projects", {}, "uno"))
    labs.append(Lab("nucleo-g474re", PROJECT_LAB, "Proyecto generado", "projects", {}, "project_main"))
    # Línea T, T2.7: y los de la ESP32-S3 en Arduino-ESP32, con el proyecto de framework-labs (QEMU).
    for board, env in PROJECT_ESP32.items():
        labs.append(Lab(board, PROJECT_LAB, "Proyecto generado", "projects", {}, env, pack="esp32-arduino"))
    return labs


def find(board: str, lab_id: str, fmt: str | None = None) -> Lab:
    """El lab de esa placa; con `fmt`, el de ese formato (Etapa 27: un SEN-0x es "wasm" o "bin")."""
    for lab in catalogue():
        if lab.board == board and lab.id == lab_id and (fmt is None or lab.format == fmt):
            return lab
    raise LabError("unknown_lab")


def check_files(lab: Lab, files: dict[str, str]) -> dict[str, str]:
    """Los archivos del alumno, si son aceptables: nombres de fuente simples, pocos y chicos.

    Un archivo que el lab ya trae se reemplaza; uno nuevo se agrega (esp-labs). Lo que no se
    manda queda como en el lab original.
    """
    if not files:
        raise LabError("no_files")
    if len(files) > (settings.MAX_PROJECT_FILES if lab.family == "projects" else settings.MAX_FILES):
        raise LabError("too_many_files")
    total = 0
    for name, text in files.items():
        if not SOURCE_NAME.match(name):
            raise LabError("bad_file_name")
        if lab.family in ("handbook-fw", "uno-labs", "wasm-labs", "sensor-labs", "framework-labs") and name not in lab.files:
            raise LabError("bad_file_name")
        size = len(text.encode("utf-8"))
        if size > settings.MAX_FILE_BYTES:
            raise LabError("file_too_large")
        total += size
    if total > settings.MAX_TOTAL_BYTES:
        raise LabError("too_large")
    return files


def prepare(lab: Lab, files: dict[str, str], job: Path) -> Path:
    """Arma el árbol del trabajo en `job` y devuelve la carpeta donde se corre `pio run`."""
    job.mkdir(parents=True)
    if lab.family == "esp-labs":
        root = _esp_labs_root()
        shutil.copy2(root / "common.ini", job / "common.ini")
        shutil.copytree(root / "kit", job / "kit")
        project = job / "labs" / lab.id
        project.mkdir(parents=True)
        shutil.copy2(root / "labs" / lab.id / "platformio.ini", project / "platformio.ini")
        shutil.copytree(root / "labs" / lab.id / "src", project / "src")
        (job / ".pio").mkdir()
        # Etapa 27: las librerías del lab (make esp-labs-deps) van copiadas al trabajo. PlatformIO
        # escribe un .lock en libdeps aunque no instale nada, así que una caché compartida montada
        # de solo lectura hacía fallar todo lab con lib_deps (03-display, el RFID, el sonido).
        libs = root / ".pio" / "libdeps" / lab.target
        if libs.is_dir():
            shutil.copytree(libs, job / ".pio" / "libdeps" / lab.target, symlinks=True)
        for name, text in files.items():
            (project / "src" / name).write_text(text, encoding="utf-8")
        return project
    if lab.family == "wasm-labs":
        # Solo las fuentes del alumno: compile.sh pone el resto desde el repo (en solo lectura).
        (job / "src").mkdir(parents=True)
        for name, text in files.items():
            (job / "src" / name).write_text(text, encoding="utf-8")
        return job
    if lab.family == "projects":
        return _prepare_project(lab, files, job)
    if lab.family == "sensor-labs":
        return _prepare_sensor_lab(lab, files, job)
    if lab.family == "framework-labs":
        template = settings.REPO / "packs" / "firmware" / lab.pack
        project = job / "project"
        project.mkdir()
        shutil.copy2(template / "platformio.ini", project / "platformio.ini")
        if (template / "include").is_dir():
            shutil.copytree(template / "include", project / "include")
        (project / "src").mkdir()
        for name, text in {**lab.files, **files}.items():
            (project / "src" / name).write_text(text, encoding="utf-8")
        return project
    if lab.family == "uno-labs":
        project = job / "project"
        project.mkdir()
        shutil.copy2(_uno_project() / "platformio.ini", project / "platformio.ini")
        _uno_libraries(project)
        (project / "src").mkdir()
        (project / "src" / "main.cpp").write_text(files.get("main.cpp", lab.files["main.cpp"]), encoding="utf-8")
        return project
    template = settings.REPO / "packs" / "firmware" / "nucleo-g474re"
    project = job / "project"
    project.mkdir()
    shutil.copy2(template / "platformio.ini", project / "platformio.ini")
    shutil.copytree(template / "include", project / "include")
    (project / "src" / "lab").mkdir(parents=True)
    shutil.copy2(template / "src" / "main.c", project / "src" / "main.c")
    (project / "src" / "lab" / "lab.c").write_text(files.get("main.c", lab.files["main.c"]), encoding="utf-8")
    return project


def _prepare_project(lab: Lab, files: dict[str, str], job: Path) -> Path:
    """Un proyecto generado: la plantilla de la placa y los archivos del alumno en src/ (Uno, el
    sketch como main.cpp; ESP32, igual) o en src/lab/ (NUCLEO, junto a project.c). Uno sin main.cpp, o NUCLEO
    sin project.c, no compila: se rechaza antes."""
    project = job / "project"
    if lab.board == "arduino-uno-r3":
        if "main.cpp" not in files:
            raise LabError("bad_file_name")
        project.mkdir()
        shutil.copy2(_uno_project() / "platformio.ini", project / "platformio.ini")
        _uno_libraries(project)
        dest = project / "src"
    elif lab.board in PROJECT_ESP32:
        if "main.cpp" not in files:
            raise LabError("bad_file_name")
        project.mkdir()
        shutil.copy2(settings.REPO / "packs" / "firmware" / lab.pack / "platformio.ini", project / "platformio.ini")
        dest = project / "src"
    else:
        if "project.c" not in files:
            raise LabError("bad_file_name")
        template = settings.REPO / "packs" / "firmware" / "nucleo-g474re"
        project.mkdir()
        shutil.copy2(template / "platformio.ini", project / "platformio.ini")
        shutil.copytree(template / "include", project / "include")
        (project / "src").mkdir()
        shutil.copy2(template / "src" / "main.c", project / "src" / "main.c")
        dest = project / "src" / "lab"
    dest.mkdir(parents=True)
    for name, text in files.items():
        (dest / name).write_text(text, encoding="utf-8")
    return project


# Imagen "factory" del ESP32-S3 (lo que se graba desde 0x0): las piezas y sus offsets son los de
# pioarduino para Arduino. boot_app0 marca la partición app0 como la que arranca.
FACTORY_PARTS = ((0x0, "bootloader.bin"), (0x8000, "partitions.bin"), (0xE000, None), (0x10000, "firmware.bin"))
BOOT_APP0 = Path("packages/framework-arduinoespressif32/tools/partitions/boot_app0.bin")


def factory_image(build_dir: Path, boot_app0: Path) -> bytes:
    """Une las piezas como lo hace `esptool merge_bin`, rellenando con 0xFF entre una y otra.

    pioarduino la arma al enlazar, pero si firmware.bin sale de la caché de compilación (el código
    no cambió) ese paso no corre: por eso el runner la arma siempre igual.
    """
    image = bytearray()
    for offset, name in FACTORY_PARTS:
        data = (build_dir / name).read_bytes() if name else boot_app0.read_bytes()
        if len(image) > offset:
            raise LabError("bad_image_layout")
        image.extend(b"\xff" * (offset - len(image)))
        image.extend(data)
    return bytes(image)


def artifact(lab: Lab, project: Path) -> Path:
    if lab.family == "wasm-labs":
        return project / "firmware.wasm"
    if lab.family == "esp-labs":
        build_dir = project / ".pio" / "build" / lab.target
        factory = build_dir / "firmware.factory.bin"
        if not factory.is_file() and (build_dir / "firmware.bin").is_file():
            boot_app0 = settings.REPO / ".cache" / "platformio" / BOOT_APP0
            factory.write_bytes(factory_image(build_dir, boot_app0))
        return factory
    if lab.family == "sensor-labs":
        build_dir = project / ".pio" / "build" / "esp32s3"
        factory = build_dir / "firmware.factory.bin"
        if not factory.is_file() and (build_dir / "firmware.bin").is_file():
            factory.write_bytes(factory_image(build_dir, settings.REPO / ".cache" / "platformio" / BOOT_APP0))
        return factory
    if lab.family == "framework-labs" or (lab.family == "projects" and lab.board in PROJECT_ESP32):
        build_dir = project / ".pio" / "build" / lab.target
        if lab.format == "elf":
            return build_dir / "firmware.elf"
        factory = build_dir / "firmware.factory.bin"
        if not factory.is_file() and (build_dir / "firmware.bin").is_file():
            factory.write_bytes(factory_image(build_dir, settings.REPO / ".cache" / "platformio" / BOOT_APP0))
        return factory
    if lab.family == "uno-labs" or (lab.family == "projects" and lab.board == "arduino-uno-r3"):
        return project / ".pio" / "build" / lab.target / "firmware.hex"
    return project / ".pio" / "build" / "nucleo_g474re" / "firmware.elf"


def wasm_command(lab: Lab, job: Path, name: str) -> list[str]:
    """Etapa 17.5: wasi-sdk compila el lab con tools/wasm/compile.sh, el repo en solo lectura."""
    return [
        settings.DOCKER, "run", "--rm", "--name", name,
        "--network", "none",
        "--memory", settings.WASM_MEMORY, "--memory-swap", settings.WASM_MEMORY,
        "--cpus", settings.BUILD_CPUS,
        "--pids-limit", str(settings.BUILD_PIDS),
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "-u", f"{settings.UID}:{settings.GID}",
        "-e", "HOME=/tmp",
        "-v", f"{settings.REPO}:/repo:ro",
        "-v", f"{job}:/job",
        "-w", "/job",
        settings.WASM_IMAGE,
        "sh", "/repo/tools/wasm/compile.sh", "/repo", "/job/firmware.wasm", lab.target, "/job/src",
    ]


def _esp_labs_build_cache() -> Path:
    """The esp-labs' shared cache, or one beside the other boards' when that folder is not ours (an
    install from before Etapa 18.8 left it as root's, and only its owner can give it back)."""
    shared = settings.REPO / "upstream" / "esp-labs" / ".pio"
    try:
        for sub in ("libdeps", "build-cache"):
            (shared / sub).mkdir(parents=True, exist_ok=True)
        if os.access(shared / "build-cache", os.W_OK):
            return shared / "build-cache"
    except PermissionError:
        pass
    cache = settings.REPO / ".cache" / "runner" / "build-cache" / "esp-labs"
    cache.mkdir(parents=True, exist_ok=True)
    return cache


def build_command(lab: Lab, job: Path, project: Path, name: str) -> list[str]:
    """`docker run` de un trabajo de compilación: sin red, con cuotas y sin privilegios."""
    if lab.family == "wasm-labs":
        return wasm_command(lab, job, name)
    repo = settings.REPO
    pio_core = "/repo/.cache/platformio"  # el entorno de pioarduino guarda esta ruta absoluta
    cmd = [
        settings.DOCKER, "run", "--rm", "--name", name,
        "--network", "none",
        "--memory", settings.BUILD_MEMORY, "--memory-swap", settings.BUILD_MEMORY,
        "--cpus", settings.BUILD_CPUS,
        "--pids-limit", str(settings.BUILD_PIDS),
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "-u", f"{settings.UID}:{settings.GID}",
        "-e", "HOME=/tmp",
        "-e", f"PLATFORMIO_CORE_DIR={pio_core}",
        "-e", "PLATFORMIO_SETTING_ENABLE_TELEMETRY=no",
        "-v", f"{repo / '.cache' / 'platformio'}:{pio_core}",
    ]
    # Etapa 18.8: the build runs as the host's user (-u), but a bind mount whose host folder does
    # not exist is created by the Docker daemon, as root: that is how upstream/esp-labs/.pio/ ended
    # up root's. Every mounted folder is created here first, by the runner's user.
    (repo / ".cache" / "platformio").mkdir(parents=True, exist_ok=True)
    if lab.family == "esp-labs":
        cmd += [
            "-v", f"{job}:/job",
            "-v", f"{_esp_labs_build_cache()}:/job/.pio/build-cache",
            "-w", f"/job/{project.relative_to(job)}",
        ]
    else:
        cache = settings.REPO / ".cache" / "runner" / "build-cache" / lab.board
        cache.mkdir(parents=True, exist_ok=True)
        cmd += [
            "-e", f"LAB_ENTRY={lab.target}",
            "-e", "PLATFORMIO_BUILD_CACHE_DIR=/build-cache",
            "-v", f"{cache}:/build-cache",
            "-v", f"{project}:/job",
            "-w", "/job",
        ]
    if lab.family in ARDUINO_LIB_FAMILIES and (lab.board == "arduino-uno-r3" or lab.board in PROJECT_ESP32):
        cmd += ["-e", f"PLATFORMIO_LIB_EXTRA_DIRS={ARDUINO_LIBS}"]
    # Sin --silent: con él pioarduino no arma firmware.factory.bin.
    if lab.family == "framework-labs" or (lab.family == "projects" and lab.board in PROJECT_ESP32):
        return [*cmd, settings.BUILD_IMAGE, "pio", "run", "-e", lab.target]
    return [*cmd, settings.BUILD_IMAGE, "pio", "run"]


DIAGNOSTIC = re.compile(r"^(?P<path>[^\s:][^:]*):(?P<line>\d+):(?:(?P<col>\d+):)? (?P<kind>error|warning|fatal error): (?P<msg>.*)$")


def diagnostics(lab: Lab, log: str) -> list[dict]:
    """Errores y avisos del compilador sobre los archivos del alumno, con el nombre que él ve."""
    out: list[dict] = []
    for line in log.splitlines():
        match = DIAGNOSTIC.match(line.strip())
        if not match:
            continue
        path = match.group("path")
        name = Path(path).name
        if lab.family == "handbook-fw":
            if name != "lab.c":
                continue
            name = "main.c"
        elif lab.family == "wasm-labs":
            # compile.sh compila desde su carpeta de trabajo: "./main.c"; los de la capa, "compat/…".
            if not path.startswith("./") or name not in lab.files:
                continue
        elif "/src/" not in f"/{path}" and not path.startswith("src/"):
            continue
        out.append(
            {
                "file": name,
                "line": int(match.group("line")),
                "column": int(match.group("col") or 0),
                "severity": "warning" if match.group("kind") == "warning" else "error",
                "message": match.group("msg"),
            }
        )
    return out[:50]
