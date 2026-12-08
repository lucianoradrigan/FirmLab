"""Static checks only; NOT a substitute for ESP-IDF compilation or hardware validation."""
from pathlib import Path
import ast, re, json, subprocess, sys
root = Path(__file__).resolve().parents[1]
src = (root / 'main/BMI270_MQTT.c').read_text()
blob = re.search(r'static const uint8_t bmi270_config_file\[\] = \{(.*?)\};', src, re.S)
assert blob and len(re.findall(r'0x[0-9a-fA-F]{1,2}', blob.group(1))) == 8192
assert 'CONFIG_BMI_WIFI_SSID' in src and 'CONFIG_BMI_MQTT_URI' in src
assert 'bmi270_upload_config' in src and 'vTaskDelayUntil' in src
assert 'esp32/vibracion' in src
for name in ('servidor_grafico_MQTT.py','simular_telemetria.py'):
    ast.parse((root/'pc'/name).read_text())
print('PASS: static source checks, config length and Python syntax')
