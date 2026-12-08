# Lab 05 — ESP32-S3 + BMI270 + MQTT + Python (ESP-IDF 5.5.x)

This is a **teaching project adapted from the two supplied source files**. The compiled firmware and the Python GUI have not been tested on a physical ESP32-S3/BMI270 in this environment.

## Directory layout

- `CMakeLists.txt` — ESP-IDF project root
- `main/BMI270_MQTT.c` — full C source with the 8 KiB BMI270 config blob; **no embedded Wi-Fi password**
- `main/CMakeLists.txt` — ESP-IDF component dependencies
- `main/Kconfig.projbuild` — network settings exposed in menuconfig
- `sdkconfig.defaults` — ESP32-S3 target, FreeRTOS 1000 Hz tick
- `pc/servidor_grafico_MQTT.py` — Paho MQTT subscriber and Matplotlib GUI (NOT the broker)
- `pc/simular_telemetria.py` — synthetic MQTT payload source for testing, not sensor measurements
- `mosquitto-lab.conf` — **insecure, local-only** broker setup
- `tools/test_project_static.py` — source/checks without actual ESP-IDF build

## Hardware

Example code: ESP32-S3 GPIO2=SCL, GPIO42=SDA; BMI270 I2C address `0x68`; 400 kHz; external SDA/SCL pull-ups to a compatible I/O rail. Verify pin availability, BMI270 module supply/regulator/logic levels, SDO and CSB strapping **before** connecting. A *bare* BMI270 is not necessarily 3.3 V supply-compatible. Power must follow your breakout board schematic and manufacturer data sheet.

## Firmware build and flash (from this folder)

Open an ESP-IDF 5.5.x terminal and run:

```shell
idf.py set-target esp32s3
idf.py menuconfig
idf.py build
idf.py -p COM5 flash monitor
```

Use the actual COM/tty device, not necessarily COM5. In menuconfig set **BMI270 lab: network settings** (Wi-Fi SSID and password; broker URI such as `mqtt://192.168.1.10:1883`). The PC's LAN IP is not `localhost` as seen from the ESP32. Verify FreeRTOS tick rate `CONFIG_FREERTOS_HZ=1000` and correct I2C pins/address.

## PC broker and graph

Install Mosquitto. On an isolated test network only:

```shell
mosquitto -c mosquitto-lab.conf -v
mosquitto_sub -h 127.0.0.1 -t esp32/vibracion -v
```

Open a separate PC terminal:

```shell
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Linux/macOS: source .venv/bin/activate
python -m pip install -r requirements.txt
python pc/servidor_grafico_MQTT.py
```

Python uses `MQTT_HOST` (default `127.0.0.1`), `MQTT_PORT` (default `1883`), and `MQTT_TOPIC` (default `esp32/vibracion`) environment variables. Run Python on a desktop with a graphical backend.

Offline JSON test: `python pc/simular_telemetria.py --dry-run --count 1` (requires packages installed). Broker-end test: `python pc/simular_telemetria.py --count 20`. Synthetic data must never be presented as measured BMI270 output.

## Design limitations and provenance

- The firmware is adapted from user-supplied `BMI270_MQTT.c`, retaining its large BMI270 configuration blob, RMS formula, FFT and MQTT payload schema. Changes include Kconfig instead of hardcoded network details, segmented 64-byte I2C config upload, external I2C pull-up requirement, basic errors checks and a 5 ms FreeRTOS sampling period.
- Python is adapted from user-supplied `servidor_grafico_MQTT.py`, with configurable broker env variables.
- Sampling still needs *hardware validation*; 200 Hz requested ODR is not proof of exactly 200 fresh accepted samples/s. For demanding applications use data-ready interrupt/FIFO/sensor timestamp.
- This lab uses anonymous, unencrypted local MQTT (`mqtt://`) and QoS 0; it is not a secure production design. Do not expose Mosquitto listener publicly.
- `idf.py build`, real flashing, actual BMI270 readings and GUI execution with a live broker **were not validated here** because no ESP-IDF toolchain/board/broker is installed.

## Pin remapping
Baseline BMI270 I2C uses SDA GPIO42 and SCL GPIO2 (not the SPI reference node). For a separate lab move SDA/SCL to GPIO8/9 and change I2C_MASTER_SDA_IO and I2C_MASTER_SCL_IO in main/BMI270_MQTT.c. Retain address 0x68 if SDO agrees, move external pull-ups, verify I/O voltage, and recheck ID and MQTT sample stream. GPIO42 can conflict with external JTAG.
