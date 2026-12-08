# Firmware Handbook v7 – Annotated BMI270/MQTT source-code tutorial

## Base and scope
- Starts from the supplied, verified v6 Overleaf ZIP (70 pages).
- The v6 document contents, fonts, packages, style, and example firmware/Python files are preserved. No functional firmware changes are made.
- The new module `supplements/10_bmi270_mqtt_code_walkthrough.tex` is included **inside** `supplements/09_bmi270_mqtt_guided_project.tex`, after the task/buffer architecture diagram and before the numerical timing examples.
- The new v7 PDF is 82 pages.

## Exact source anchors and captured code figures

| Source function / concept | Actual file lines | Figure file |
|---|---:|---|
| `app_main`: sensor startup, queues, tasks | C 1023–1045 | `figures/code_walkthrough/boot.png` |
| I2C master and device initialization | C 188–207 | `i2c.png` |
| Configuration upload and initialization verification | C 750–773 | `sensor_init.png` |
| Data-ready, raw bytes, 16-bit signed conversion | C 690–710 | `sensor_read.png` |
| Periodic sampling and circular buffers | C 884–911 | `sampling.png` |
| AC RMS, fs estimate, queue transfer | C 928–945 | `rms.png` |
| Hann/FFT setup | C 787–811 | `fft.png` |
| Wi-Fi event handler | C 93–110 | `wifi.png` |
| MQTT event handler and client | C 152–178 | `mqtt.png` |
| FFT/JSON/publish | C 966–991 | `publish.png` |
| Python subscription and message callback | Python 38–62 | `python_rx.png` |
| Python 2D spectral-history buffer | Python 65–82 | `python_display.png` |

The 12 code images are rendered from exact source line ranges, using the original filenames and line numbers. They are not captures of running devices, and no simulated test outputs are shown as measured data. To regenerate the images (optional): install packages in `tools/requirements_code_figures.txt` and run `python tools/generate_code_figures.py` in the project root. This script uses local installed fonts; no font files are distributed.

## Technical educational additions
- Firmware boot order, initial Wi-Fi and sensor dependencies.
- I2C wiring, pull-up physical dynamics, device address and repeated-start reads.
- BMI270 initialization state and configuration image, chip identity and internal status.
- Signed 16-bit acceleration conversion and physical unit example.
- FreeRTOS task timing, ring buffers, overlap, queue ownership and dropping of windows under load.
- Mean-subtracted AC RMS, FFT of magnitude rather than axis spectra, Hann correction limits.
- ESP-IDF Wi-Fi callback state transitions and stale connected-bit risk.
- MQTT event-driven session, QoS 0, JSON payload structure and missing acknowledgement/sequence checks.
- Python Paho callback, thread lock, rolling history, plot timing and schema checks.
- End-to-end fault localization diagram and 3 follow-up student experiments.

## Validation performed
- `latexmk -pdf` succeeds using pdfLaTeX, producing 82 pages and no overfull boxes, unresolved references, or duplicate labels.
- A fresh unzip/compile was performed from the final ZIP.
- `python -m py_compile` passes for the Python laboratory receiver, simulator, and code-figure generator.
- `python lab_projects/05_bmi270_mqtt/tools/test_project_static.py` passes static checks.
- Figure text/layout was inspected in rendered PDF pages.

## Not verified
- No ESP-IDF build or physical flasher/hardware test is claimed.
- No sensor timestamps, measured sample rate or broker packet delivery were invented.
