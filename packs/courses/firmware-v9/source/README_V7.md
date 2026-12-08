# Firmware Handbook v7 – BMI270/MQTT code explained

Compilable LaTeX document with annotated real source excerpts and a complete ESP32-S3/BMI270/MQTT laboratory.

## Build
1. Open `main.tex` in Overleaf (set PDFLaTeX) or run `latexmk -pdf main.tex` locally.
2. The real firmware is under `lab_projects/05_bmi270_mqtt/` and is built separately with ESP-IDF 5.5.x. Overleaf only compiles documentation.
3. The new walkthrough is `supplements/10_bmi270_mqtt_code_walkthrough.tex`, included from `supplements/09_bmi270_mqtt_guided_project.tex`.
4. Code screenshot-style figures are located in `figures/code_walkthrough/`; they are faithful renderings of the shipped source, not IDE/runtime screenshots.

The material keeps the earlier v6 functionality and cautions that firmware compilation and hardware validation require a separate ESP-IDF environment and ESP32-S3/BMI270 board.
