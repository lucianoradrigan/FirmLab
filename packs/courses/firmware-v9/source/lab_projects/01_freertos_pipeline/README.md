# 01_freertos_pipeline

Target: ESP32-S3, teaching reference ESP-IDF v5.5.6.

Open this folder in an activated ESP-IDF shell and run:

```sh
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor
```

Adapt GPIO pin numbers to the physical board schematic. No ESP-IDF build or hardware run was performed in the documentation-generation environment. The examples are teaching starters and not production firmware.
