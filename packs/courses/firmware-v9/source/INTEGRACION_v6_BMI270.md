# Handbook firmware v6 — Integración del laboratorio BMI270/MQTT

## Modificaciones realizadas

- **Base preservada:** Handbook firmware v5 de 61 páginas, capítulos, ocho módulos y cuatro proyectos existentes.
- **Nuevo módulo:** `supplements/09_bmi270_mqtt_guided_project.tex`, incluido desde `body.tex` después de la validación y antes de las referencias. Explica la topología ESP32-S3/BMI270/Mosquitto/Python; conexiones y alimentación; proyecto CMake, `menuconfig`, compilación, flasheo, monitor, despliegue del broker, visualización, RMS, FFT, sincronización, pruebas y problemas comunes.
- **Nuevo laboratorio independiente:** `lab_projects/05_bmi270_mqtt/`, con CMake y código C completo de usuario, adaptado, Python con plotting, simulador de telemetría claramente sintética, configuración local Mosquitto y verificaciones estáticas.
- **Trazabilidad:** Copias de los dos archivos originales bajo `reference/`. El archivo C original se conserva **con credenciales y dirección privada sustituidas por marcadores**; el código de la versión de laboratorio se configura mediante `menuconfig`.

## Cambios intencionados sobre los archivos entregados

1. Se retiraron credenciales Wi-Fi incrustadas y dirección del broker específica de la red original. Los parámetros pasan a `main/Kconfig.projbuild`.
2. Se configuró explícitamente el proyecto para ESP32-S3 y un tick de FreeRTOS de 1 kHz.
3. La carga de 8192 bytes para BMI270 ahora usa transacciones de 64 bytes y actualiza `INIT_ADDR_0/1` para cada bloque; se conserva el blob original suministrado.
4. La tarea de adquisición usa `vTaskDelayUntil` con paso nominal de 5 ms (en lugar de retraso de 1 ms) y continúa comprobando `drdy_acc` del sensor. **No sustituye** una adquisición sincronizada con interrupción/FIFO ni acredita por sí sola `f_s=200 Hz` exactos.
5. Se deshabilita el uso de pull-ups I2C internos para exigir resistencias externas calculadas según el hardware.
6. Se refuerza comprobación de errores de escritura de registros de inicialización y configuración.
7. El script Python conserva la interfaz gráfica original; incorpora `MQTT_HOST`, `MQTT_PORT`, `MQTT_TOPIC` como variables de entorno opcionales.
8. El simulador crea datos **sintéticos** para un test independiente del hardware.

## Verificaciones realizadas

- `python -m py_compile` sobre el receptor y simulador: correcto.
- Test estático: blob con exactamente 8192 bytes, configuración de red sin credenciales hardcoded, existencia del upload fragmentado y periodo de tarea: correcto.
- `latexmk -pdf` con pdfLaTeX: documento completo compilado, **70 páginas**, sin referencias LaTeX indefinidas; las advertencias menores heredadas de tablas se mantienen.
- Segunda compilación independiente a partir del ZIP final: descrita en el registro de verificación y realizada separadamente.

## No verificado y por tanto no asegurado

- Ejecución de `idf.py build`, flasheo o monitor físico: ESP-IDF no está instalado en este entorno de elaboración.
- Funcionamiento eléctrico del sensor concreto, interrupción DRDY, 400 kHz efectivos y tolerancia de voltaje: no hay placa disponible.
- Conectividad Mosquitto real ni gráfica viva con hardware: no hay broker de laboratorio conectado en el entorno.
- Rendimiento RMS/FFT medido, pérdida de mensajes y jitter: solo se han calculado valores nominales, no medido.

## Referencias

- ESP-IDF 5.5, `idf.py`: https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32s3/api-guides/tools/idf-py.html
- ESP-IDF 5.5.6, I2C: https://docs.espressif.com/projects/esp-idf/en/v5.5.6/esp32s3/api-reference/peripherals/i2c.html
- Bosch BMI270: https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bmi270-ds000.pdf
- Mosquitto: https://mosquitto.org/documentation/
