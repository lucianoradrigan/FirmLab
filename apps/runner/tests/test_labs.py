import json
import shutil
from pathlib import Path

import pytest

from firmlab_runner import labs, settings


def test_catalogue_has_both_boards():
    found = {(lab.board, lab.id) for lab in labs.catalogue()}
    assert ("esp32-s3-devkitc1", "02-led") in found
    assert ("nucleo-g474re", "ST-26") in found
    assert ("nucleo-g474re", "ST-21") in found


def test_lab_sources_are_the_originals():
    led = labs.find("esp32-s3-devkitc1", "02-led")
    assert led.format == "bin" and led.target == "02-led"
    assert "ledcAttach" in led.files["main.cpp"]
    st26 = labs.find("nucleo-g474re", "ST-26")
    assert st26.format == "elf" and st26.target == "uart_demo"
    assert "HAL_UART_Receive_IT" in st26.files["main.c"]


def test_unknown_lab():
    with pytest.raises(labs.LabError, match="unknown_lab"):
        labs.find("nucleo-g474re", "ST-99")


@pytest.mark.parametrize(
    ("files", "code"),
    [
        ({}, "no_files"),
        ({"../main.cpp": ""}, "bad_file_name"),
        ({"platformio.ini": ""}, "bad_file_name"),
        ({"src/main.cpp": ""}, "bad_file_name"),
        ({".hidden.c": ""}, "bad_file_name"),
        ({"main.cpp": "x" * (settings.MAX_FILE_BYTES + 1)}, "file_too_large"),
        ({f"f{i}.c": "" for i in range(settings.MAX_FILES + 1)}, "too_many_files"),
    ],
)
def test_rejected_files(files, code):
    with pytest.raises(labs.LabError, match=code):
        labs.check_files(labs.find("esp32-s3-devkitc1", "02-led"), files)


def test_handbook_lab_takes_only_its_file():
    st26 = labs.find("nucleo-g474re", "ST-26")
    assert labs.check_files(st26, {"main.c": "void uart_demo(void) {}"})
    with pytest.raises(labs.LabError, match="bad_file_name"):
        labs.check_files(st26, {"extra.c": ""})


def test_prepare_esp_lab(tmp_path: Path):
    lab = labs.find("esp32-s3-devkitc1", "02-led")
    project = labs.prepare(lab, {"main.cpp": "// alumno", "extra.h": "#pragma once"}, tmp_path / "job")
    assert project == tmp_path / "job" / "labs" / "02-led"
    assert (project / "src" / "main.cpp").read_text() == "// alumno"
    assert (project / "src" / "extra.h").is_file()
    # La misma profundidad que en el monorepo: ../../common.ini y ../../kit
    assert (project / ".." / ".." / "common.ini").resolve().is_file()
    assert (project / ".." / ".." / "kit").resolve().is_dir()


def test_prepare_handbook_lab(tmp_path: Path):
    lab = labs.find("nucleo-g474re", "ST-26")
    project = labs.prepare(lab, {"main.c": "// alumno"}, tmp_path / "job")
    assert (project / "src" / "lab" / "lab.c").read_text() == "// alumno"
    assert (project / "src" / "main.c").is_file() and (project / "include" / "main.h").is_file()


def test_build_command_is_isolated(tmp_path: Path):
    lab = labs.find("nucleo-g474re", "ST-26")
    cmd = labs.build_command(lab, tmp_path, tmp_path / "project", "eia-build-x")
    joined = " ".join(cmd)
    for flag in ("--network none", "--cap-drop ALL", "no-new-privileges", "--pids-limit", "--memory"):
        assert flag in joined
    assert "LAB_ENTRY=uart_demo" in cmd
    assert cmd[-2:] == ["pio", "run"]
    assert "/var/run/docker.sock" not in joined


def test_build_command_creates_its_mounted_folders_as_the_runner_user(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    # Etapa 18.8: Docker would create a missing bind-mount folder as root.
    lab = labs.find("esp32-s3-devkitc1", "02-led")
    monkeypatch.setattr(settings, "REPO", tmp_path)
    cmd = labs.build_command(lab, tmp_path / "job", tmp_path / "job" / "labs" / "02-led", "eia-build-x")
    shared = tmp_path / "upstream" / "esp-labs" / ".pio"
    for folder in (shared / "libdeps", shared / "build-cache", tmp_path / ".cache" / "platformio"):
        assert folder.is_dir() and folder.stat().st_uid == settings.UID
    assert cmd[cmd.index("-u") + 1] == f"{settings.UID}:{settings.GID}"


def test_esp_labs_build_when_their_shared_folder_is_not_the_runners(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """C0.1: an install from before 18.8 has upstream/esp-labs/.pio as root's, and every build of an
    ESP32 lab ended in a PermissionError. The build cache then goes with the other boards' ones."""
    lab = labs.find("esp32-s3-devkitc1", "02-led")
    monkeypatch.setattr(settings, "REPO", tmp_path)
    shared = tmp_path / "upstream" / "esp-labs" / ".pio"
    (shared / "libdeps").mkdir(parents=True)
    shared.chmod(0o555)
    try:
        cmd = labs.build_command(lab, tmp_path / "job", tmp_path / "job" / "labs" / "02-led", "eia-build-x")
    finally:
        shared.chmod(0o755)
    mounted = next(v for v in cmd if v.endswith(":/job/.pio/build-cache")).split(":")[0]
    assert mounted == str(tmp_path / ".cache" / "runner" / "build-cache" / "esp-labs")
    assert Path(mounted).stat().st_uid == settings.UID


def test_diagnostics_map_to_student_files():
    st26 = labs.find("nucleo-g474re", "ST-26")
    log = (
        "src/lab/lab.c:12:5: error: 'huart3' undeclared (first use in this function)\n"
        "src/main.c:40:1: warning: unused variable 'x'\n"
        "src/lab/lab.c:20:9: warning: implicit declaration of function 'foo'\n"
    )
    found = labs.diagnostics(st26, log)
    assert [(d["file"], d["line"], d["column"], d["severity"]) for d in found] == [
        ("main.c", 12, 5, "error"),
        ("main.c", 20, 9, "warning"),
    ]
    led = labs.find("esp32-s3-devkitc1", "02-led")
    found = labs.diagnostics(led, "src/main.cpp:7:3: error: expected ';' before '}' token\n/pio/x.h:1:1: error: nope\n")
    assert found == [
        {"file": "main.cpp", "line": 7, "column": 3, "severity": "error", "message": "expected ';' before '}' token"}
    ]


def test_factory_image_layout(tmp_path: Path):
    for name, data in (("bootloader.bin", b"B" * 10), ("partitions.bin", b"P" * 3), ("firmware.bin", b"F" * 4)):
        (tmp_path / name).write_bytes(data)
    (tmp_path / "boot_app0.bin").write_bytes(b"A" * 2)
    image = labs.factory_image(tmp_path, tmp_path / "boot_app0.bin")
    assert len(image) == 0x10000 + 4
    assert image[:10] == b"B" * 10 and image[10:11] == b"\xff"
    assert image[0x8000:0x8003] == b"PPP" and image[0xE000:0xE002] == b"AA"
    assert image[0x10000:] == b"FFFF"


def test_factory_image_matches_pioarduino():
    """Con un build real de 02-led (make fw LAB=02-led), la imagen es la misma que arma pioarduino."""
    build = settings.REPO / "upstream" / "esp-labs" / "labs" / "02-led" / ".pio" / "build" / "02-led"
    boot_app0 = settings.REPO / ".cache" / "platformio" / labs.BOOT_APP0
    reference = build / "firmware.factory.bin"
    if not (reference.is_file() and boot_app0.is_file()):
        pytest.skip("sin un build de 02-led")
    assert labs.factory_image(build, boot_app0) == reference.read_bytes()


def test_uno_labs_are_in_the_catalogue():
    """Etapa 11.1: the Arduino track's labs build to a .hex for avr8js."""
    found = {lab.id for lab in labs.catalogue() if lab.board == "arduino-uno-r3" and lab.family == "uno-labs"}
    objects = {f"OBJ-0{i}" for i in range(1, 8)}   # Etapa 23.6: the project labs; Línea T, T6: OBJ-07
    colegio = {f"COL-{i:02d}" for i in range(1, 15)}   # Etapa 24.3 y T2b.10: the Colegio projects
    systems = {f"SYS-{i:02}" for i in range(1, 14)}   # Línea T, T2c and T2d: the systems labs
    assert found == {f"UNO-0{i}" for i in range(1, 8)} | objects | colegio | systems
    blink = labs.find("arduino-uno-r3", "UNO-01")
    assert blink.format == "hex" and blink.family == "uno-labs" and blink.target == "uno"
    assert "LED_BUILTIN" in blink.files["main.cpp"] and blink.title.startswith("UNO-01")


def test_prepare_uno_lab(tmp_path: Path):
    lab = labs.find("arduino-uno-r3", "UNO-03")
    project = labs.prepare(lab, {"main.cpp": "// alumno"}, tmp_path / "job")
    assert (project / "src" / "main.cpp").read_text() == "// alumno"
    assert "atmelavr@" in (project / "platformio.ini").read_text()
    assert labs.artifact(lab, project) == project / ".pio" / "build" / "uno" / "firmware.hex"
    with pytest.raises(labs.LabError, match="bad_file_name"):
        labs.check_files(lab, {"other.cpp": ""})


def test_prepare_uno_lab_brings_the_servo_and_keypad_libraries(tmp_path: Path):
    """Etapa 24: a Colegio project includes <Servo.h> or <Keypad.h>; the core does not have them."""
    lab = labs.find("arduino-uno-r3", "COL-07")
    assert "#include <Servo.h>" in lab.files["main.cpp"]
    project = labs.prepare(lab, {"main.cpp": lab.files["main.cpp"]}, tmp_path / "job")
    assert (project / "lib" / "Servo" / "src" / "Servo.h").is_file()
    assert (project / "lib" / "Keypad" / "src" / "Keypad.cpp").is_file()
    assert not (project / "lib" / "README.md").exists()


# Etapa 17.5: los labs de sensores de la ESP32 que corren como WebAssembly.
def test_wasm_labs_are_in_the_catalogue():
    found = {lab.id: lab for lab in labs.catalogue() if lab.family == "wasm-labs"}
    assert sorted(found) == ["FOC-01", "SEN-01", "SEN-02", "SEN-03", "SEN-04", "SEN-05"]
    # Línea T, T2d.2: an algorithm has its own files, and no firmware for QEMU.
    assert sorted(found["FOC-01"].files) == ["foc.c", "foc.h", "main.c"]
    with pytest.raises(labs.LabError):
        labs.find("esp32-s3-devkitc1", "FOC-01", "bin")
    bme = labs.find("esp32-s3-devkitc1", "SEN-02")
    assert bme.format == "wasm" and bme.target == "bme688"
    assert sorted(bme.files) == ["bme688.c", "bme688.h", "main.c"]
    assert sorted(labs.find("esp32-s3-devkitc1", "SEN-01").files) == ["main.c"]
    # Etapa 27: a SEN lab is there twice, as "wasm" and as "bin" (sensor-labs); (board, id, format) is unique.
    ids = [(lab.board, lab.id, lab.format) for lab in labs.catalogue()]
    assert len(ids) == len(set(ids))


def test_wasm_lab_takes_only_its_files(tmp_path: Path):
    lab = labs.find("esp32-s3-devkitc1", "SEN-03")
    with pytest.raises(labs.LabError, match="bad_file_name"):
        labs.check_files(lab, {"other.c": "int x;"})
    labs.check_files(lab, {"main.c": "void app_main(void) {}"})
    work = tmp_path / "work"
    project = labs.prepare(lab, {"main.c": "void app_main(void) {}"}, work)
    assert project == work and (work / "src" / "main.c").read_text() == "void app_main(void) {}"
    assert labs.artifact(lab, project) == work / "firmware.wasm"


def test_wasm_build_command_is_isolated(tmp_path: Path):
    lab = labs.find("esp32-s3-devkitc1", "SEN-04")
    cmd = labs.build_command(lab, tmp_path, tmp_path, "eia-build-x")
    joined = " ".join(cmd)
    assert "--network none" in joined and "--cap-drop ALL" in joined
    assert f"{labs.settings.REPO}:/repo:ro" in cmd
    assert cmd[-5:] == ["/repo/tools/wasm/compile.sh", "/repo", "/job/firmware.wasm", "bmm350", "/job/src"]


def test_wasm_diagnostics_are_the_students_files():
    lab = labs.find("esp32-s3-devkitc1", "SEN-02")
    log = "./bme688.c:12:5: error: use of undeclared identifier 'x'\ncompat/firmlab_wasm.c:3:1: warning: nope\n"
    assert labs.diagnostics(lab, log) == [
        {"file": "bme688.c", "line": 12, "column": 5, "severity": "error", "message": "use of undeclared identifier 'x'"}
    ]


# Etapa 20.4: los proyectos que genera FirmLab compilan con la plantilla de su placa.
def test_generated_projects_use_the_board_templates(tmp_path: Path):
    uno = labs.find("arduino-uno-r3", labs.PROJECT_LAB)
    assert uno.family == "projects" and uno.format == "hex" and uno.files == {}
    project = labs.prepare(uno, labs.check_files(uno, {"main.cpp": "// sketch", "bme688.c": "", "bme688.h": ""}), tmp_path / "uno")
    assert (project / "src" / "bme688.c").is_file() and "atmelavr@" in (project / "platformio.ini").read_text()
    assert labs.artifact(uno, project) == project / ".pio" / "build" / "uno" / "firmware.hex"

    nucleo = labs.find("nucleo-g474re", labs.PROJECT_LAB)
    assert nucleo.format == "elf" and nucleo.target == "project_main"
    project = labs.prepare(nucleo, {"project.c": "void project_main(void) {}", "project_pins.h": ""}, tmp_path / "nucleo")
    assert (project / "src" / "lab" / "project.c").is_file() and (project / "src" / "main.c").is_file()
    assert "LAB_ENTRY_project_main" in (project / "src" / "main.c").read_text()
    cmd = labs.build_command(nucleo, tmp_path / "nucleo", project, "eia-build-x")
    assert "LAB_ENTRY=project_main" in cmd and "--network" in cmd


def test_generated_projects_of_the_esp32_build_for_qemu(tmp_path: Path):
    """Línea T, T2.7: el sketch de Arduino-ESP32, con el proyecto de framework-labs."""
    for board, env in (("esp32-s3-devkitc1", "devkitc1"), ("esp32-s3-wroom-1", "devkitc1"), ("im-v2", "im_v2")):
        lab = labs.find(board, labs.PROJECT_LAB)
        assert lab.family == "projects" and lab.format == "bin" and lab.files == {}
        job = tmp_path / board
        project = labs.prepare(lab, labs.check_files(lab, {"main.cpp": "// sketch", "bme688.c": "", "bme688.h": ""}), job)
        assert (project / "src" / "bme688.c").is_file() and "pioarduino" in (project / "platformio.ini").read_text()
        assert labs.build_command(lab, job, project, "p")[-2:] == ["-e", env]
        assert labs.artifact(lab, project) == project / ".pio" / "build" / env / "firmware.factory.bin"
        with pytest.raises(labs.LabError, match="bad_file_name"):
            labs.prepare(lab, {"other.cpp": ""}, tmp_path / f"{board}-x")


def test_generated_projects_need_their_main_file(tmp_path: Path):
    with pytest.raises(labs.LabError, match="bad_file_name"):
        labs.prepare(labs.find("arduino-uno-r3", labs.PROJECT_LAB), {"other.cpp": ""}, tmp_path / "a")
    with pytest.raises(labs.LabError, match="bad_file_name"):
        labs.prepare(labs.find("nucleo-g474re", labs.PROJECT_LAB), {"main.c": ""}, tmp_path / "b")
    with pytest.raises(labs.LabError, match="too_many_files"):
        labs.check_files(labs.find("nucleo-g474re", labs.PROJECT_LAB), {f"f{i}.c": "" for i in range(17)})


# Etapa 22: las variantes de framework (Arduino-ESP32 y STM32duino).
def test_framework_labs_are_in_the_catalogue_once_per_board():
    found = {(lab.board, lab.id) for lab in labs.catalogue() if lab.family == "framework-labs"}
    # Etapa 23: ESPA-06 (ESP-NOW) and the project labs OBJ-01…06, the same main.cpp in each pack.
    objects = {f"OBJ-0{i}" for i in range(1, 7)}
    motor = {"OBJ-07"}   # Línea T, T6: the ESP32 pack serves both boards
    esp = {f"ESPA-0{i}" for i in range(1, 7)} | objects | motor | {"SYS-02", "SYS-03", "SYS-07", "SYS-08"}   # T2d: the ESC; C3.3: the stepper, the arm; C3.4: the encoder
    esp |= {f"MOD-0{i}" for i in range(1, 5)} | {f"POT-{i:02}" for i in range(1, 11)}   # Línea P, P6: the module and power labs
    assert {i for b, i in found if b == "esp32-s3-devkitc1"} == esp
    assert {i for b, i in found if b == "im-v2"} == esp
    assert {i for b, i in found if b == "nucleo-g474re"} == {"STA-01", "STA-02", "STA-03", "STA-04", "STA-05", "STA-06", "STA-07", "SYS-07", "SYS-08"} | objects
    assert labs.find("im-v2", "ESPA-01").target == "im_v2" and labs.find("im-v2", "ESPA-01").format == "bin"
    assert labs.find("nucleo-g474re", "STA-02").format == "elf"
    # Etapa 27: a SEN lab is there twice, as "wasm" and as "bin" (sensor-labs); (board, id, format) is unique.
    ids = [(lab.board, lab.id, lab.format) for lab in labs.catalogue()]
    assert len(ids) == len(set(ids))


def test_framework_lab_brings_the_block_driver_it_asks_for(tmp_path: Path):
    lab = labs.find("esp32-s3-devkitc1", "ESPA-04")
    assert sorted(lab.files) == ["bme688.c", "bme688.h", "main.cpp", "sensor_bus.h"]
    with pytest.raises(labs.LabError, match="bad_file_name"):
        labs.check_files(lab, {"other.cpp": ""})
    project = labs.prepare(lab, {"main.cpp": "// alumno"}, tmp_path / "job")
    assert (project / "src" / "main.cpp").read_text() == "// alumno"
    assert (project / "src" / "bme688.c").is_file() and (project / "include" / "board_pins.h").is_file()
    assert "[env:im_v2]" in (project / "platformio.ini").read_text()
    assert labs.artifact(lab, project) == project / ".pio" / "build" / "devkitc1" / "firmware.factory.bin"


def test_framework_lab_builds_its_board_env(tmp_path: Path):
    lab = labs.find("nucleo-g474re", "STA-01")
    job = tmp_path / "job"
    project = labs.prepare(lab, {"main.cpp": "// alumno"}, job)
    cmd = labs.build_command(lab, job, project, "fw-test")
    assert cmd[-5:] == [settings.BUILD_IMAGE, "pio", "run", "-e", "nucleo_g474re"]
    assert cmd[cmd.index("--network") + 1] == "none"
    assert labs.artifact(lab, project) == project / ".pio" / "build" / "nucleo_g474re" / "firmware.elf"


def test_sensor_labs_build_the_block_example_for_qemu(tmp_path):
    """Etapa 27: a SEN lab is "wasm" by default and "bin" (the whole firmware, for QEMU) on request,
    with the same student files; the block's own driver comes from the student, its dependencies
    from packs/blocks."""
    wasm = labs.find("esp32-s3-devkitc1", "SEN-02")
    qemu = labs.find("esp32-s3-devkitc1", "SEN-02", "bin")
    assert (wasm.family, wasm.format) == ("wasm-labs", "wasm")
    assert (qemu.family, qemu.format) == ("sensor-labs", "bin")
    assert qemu.files == wasm.files
    project = labs.prepare(qemu, {"main.c": "void app_main(void) {}\n"}, tmp_path / "work")
    main = (project / "src" / "main.c").read_text(encoding="utf-8")
    assert main.startswith('#define app_main example_app_main\n#line 1 "main.c"\n')
    assert (project / "src" / "bme688.c").is_file() and (project / "src" / "board_pins.h").is_file()
    assert (project / "lib" / "firmlab-i2c" / "firmlab_i2c.c").is_file()
    assert not (project / "lib" / "bme688").exists()
    assert "lib_deps = firmlab-i2c" in (project / "platformio.ini").read_text(encoding="utf-8")
    with pytest.raises(labs.LabError, match="unknown_lab"):
        labs.find("esp32-s3-devkitc1", "SEN-02", "elf")


def test_the_microsd_lab_only_runs_whole(tmp_path):
    """C3.5: SEN-06 needs the SPI controller and its DMA: there is no WebAssembly of it."""
    lab = labs.find("esp32-s3-devkitc1", "SEN-06")
    assert (lab.family, lab.format) == ("sensor-labs", "bin")
    assert sorted(lab.files) == ["firmlab_sdcard.c", "firmlab_sdcard.h", "main.c"]
    project = labs.prepare(lab, {}, tmp_path / "work")
    assert (project / "src" / "board_pins.h").is_file()


def test_esp_lab_gets_its_own_copy_of_the_libraries(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Etapa 27: PlatformIO writes a lock in libdeps even with nothing to install, so the libraries
    (make esp-labs-deps) are copied into the job, writable and thrown away with it."""
    lab = labs.find("esp32-s3-devkitc1", "03-display")
    root = tmp_path / "esp-labs"
    shutil.copytree(labs._esp_labs_root(), root, ignore=shutil.ignore_patterns(".pio", "docs", "apps", "tools"))
    lib = root / ".pio" / "libdeps" / lab.target / "Adafruit GFX Library"
    lib.mkdir(parents=True)
    (lib / "library.json").write_text("{}", encoding="utf-8")
    monkeypatch.setattr(labs, "_esp_labs_root", lambda: root)
    labs.prepare(lab, {}, tmp_path / "job")
    assert (tmp_path / "job" / ".pio" / "libdeps" / lab.target / "Adafruit GFX Library" / "library.json").is_file()
    cmd = labs.build_command(lab, tmp_path / "job", tmp_path / "job" / "labs" / lab.id, "eia-build-x")
    assert not any("libdeps" in part and part.endswith(":ro") for part in cmd)


def test_arduino_libraries_are_for_the_students_sketches(tmp_path):
    """Línea P, P7.2: the fixed libraries of the compile image, on the Uno and the ESP32-S3 only."""
    def extra(board: str, lab_id: str, files: dict[str, str]) -> bool:
        lab = labs.find(board, lab_id)
        job = tmp_path / f"{board}-{lab_id}"
        return f"PLATFORMIO_LIB_EXTRA_DIRS={labs.ARDUINO_LIBS}" in labs.build_command(lab, job, labs.prepare(lab, files, job), "x")

    sketch = {"main.cpp": "void setup() {}\nvoid loop() {}\n"}
    assert extra("arduino-uno-r3", labs.PROJECT_LAB, sketch) and extra("esp32-s3-devkitc1", labs.PROJECT_LAB, sketch)
    assert extra("arduino-uno-r3", "UNO-01", sketch) and extra("esp32-s3-devkitc1", "ESPA-01", sketch)
    assert not extra("nucleo-g474re", labs.PROJECT_LAB, {"project.c": "void project_main(void) {}\n"})
    lock = json.loads((settings.REPO / "infra" / "docker" / "arduino-libs" / "libs.json").read_text(encoding="utf-8"))
    assert lock["path"] == labs.ARDUINO_LIBS and set(lock["boards"]) == {"arduino-uno-r3", *labs.PROJECT_ESP32}
