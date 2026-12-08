# Calibrated ADC one-shot measurement

Use modern ADC OneShot and curve-fitting calibration instead of the removed legacy ADC API.

Hardware:
- Input: GPIO1 (ADC1 channel 0 on ESP32-S3); verify board routing
- Source: Adjustable low-voltage source, start near 0.5 V, never exceed the target attenuation range
- Reference: DMM and common GND

Steps:
1. Check the ADC range and attenuation in the target datasheet.
2. Select esp32s3 target and build.
3. Start with a known safe input; log raw and calibrated millivolts.
4. Repeat for at least five voltages across the valid range.

source $IDF_PATH/export.sh
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor

Plot measured millivolts against DMM voltage. Report mean, std and maximum residual. Calibrated voltage is not guaranteed accurate over every input range or temperature.

Not hardware validated. STM32 C files are USER CODE integration modules, not standalone Cube-generated projects.

## Pin reassignment
Change ADC_GPIO from 1 to 4, disconnecting the old input. The code resolves unit/channel using adc_oneshot_io_to_channel and uses the result in configuration, calibration and reads. Expected mapping is ADC1 CH0 to CH3. Use the same conditioned voltage and compare raw/mV results.
