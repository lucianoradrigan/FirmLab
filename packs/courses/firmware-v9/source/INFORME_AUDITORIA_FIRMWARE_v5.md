# Auditoría técnica y pedagógica — Handbook ESP-IDF / ESP32-S3

**Proyecto recibido:** `ESP_IDF_Overleaf_EN_v4_Ubuntu_VSCode.zip` dentro del ZIP de Overleaf.  
**Base verificada:** `main.tex`, `body.tex`, 18 figuras y PDF de 38 páginas, compilación pdfLaTeX correcta.  
**Edición elaborada:** v5 ampliada, 61 páginas. Se conserva el texto principal y la línea gráfica, salvo correcciones puntuales y ocho módulos `supplements/` insertados antes de referencias.  
**Referencia de APIs para material nuevo:** ESP-IDF **v5.5.6**, con avisos de compatibilidad de otras ramas.  
**Límites de comprobación:** compilación LaTeX y pruebas de cálculos de Python efectuadas. No existe aquí una instalación ESP-IDF completa ni una placa, por lo que no se atribuye compilación ESP-IDF ni mediciones al hardware.

## Dictamen académico

La base es una guía breve y útil de instalación y primeras APIs, pero no constituye todavía un manual autónomo de ingeniería de firmware avanzado. El principal riesgo es presentar fragmentos de funciones periféricas o de red sin completar inicialización, ciclo de vida, control de errores ni procedimiento de prueba. A nivel universitario, cada tema debe distinguir: fenómeno físico, contrato de API, arquitectura de tareas, caso nominal, falla y evidencia experimental.

**Fortalezas preservadas:** figura de flujo de trabajo, plataforma ESP32-S3, entorno multiplataforma, VS Code y troubleshooting de Ubuntu, tabla de GPIO y restricciones, introducción de buses, ejemplos ADC, ISR, WDT, doble núcleo, redes, microSD y Hello World. El material fue conservado en su orden original.

## Matriz priorizada de hallazgos y correcciones

| Prioridad | Archivo y ubicación original aproximada | Hallazgo / riesgo para estudiantes | Implementación en v5 | Pendiente real |
|---|---|---|---|---|
| P0 | `body.tex` § MQTT, ~1430–1475 | Se publica inmediatamente después de `esp_mqtt_client_start()`, antes de que el broker necesariamente haya conectado. | Advertencia local y § `sec:fw_net_reliable` con `MQTT_EVENT_CONNECTED`, eventos y prueba de desconexión. | Ejemplo completo con credenciales/TLS y prueba de broker real. |
| P0 | `body.tex` § TCP client, ~1385–1430 | Una llamada `send()` no asegura transmisión total; falta comprobar socket, dirección, EOF/timeout, framing. | Advertencia local y helper `send_all`, framing y estados de red. | Implementación de un cliente testado en ESP-IDF y servidor de pruebas con fragmentación. |
| P0 | `body.tex` § microSD, ~1476–1522 | El encabezado CSV se agrega cada vez que se abre `"a"`; `time(NULL)` puede no representar hora válida. | Advertencia local, § `sec:fw_persistence`, esquema de timestamps y ensayo de interrupción de energía. | Proyecto SDMMC/SDSPI completo probado con el módulo concreto. |
| P1 | `body.tex` § Wi-Fi station, ~1345–1384 | Código parcial sin NVS, esp-netif, bucle de eventos y handlers, potencial confusión entre conexión Wi-Fi e IP lista. | § `sec:fw_net_reliable`, máquina de estados y retries con límites. | Ejemplo totalmente compilado y política de reconexión medida. |
| P1 | `body.tex` § I²C, ~992–1036 | Configuración del bus sin transacción de dispositivo; pull-ups en rango orientativo sin fórmula o verificación. | § `sec:fw_serial_engineering`, límites de R y C, ACK/NACK, proyecto `02_i2c_probe`. | Verificar el mapa de direcciones y tiempos de sensor físico seleccionado. |
| P1 | `body.tex` § ADC, ~1066–1151 | Código raw sin incertidumbre, calibración, muestreo medido ni comparación Wi-Fi/ADC2. | § `sec:fw_adc_engineering`, cuantización, filtro RC, calibración, proyecto `03_adc_statistics`. | Caracterización analógica con multímetro/osciloscopio reales. |
| P1 | `body.tex` § Task/dual-core, ~1152–1344 | Ejemplos de tareas con funciones ficticias y esperas periódicas que no miden deadline ni jitter. | § `sec:fw_architecture`, § `sec:fw_rtos_practical`, proyecto `01_freertos_pipeline` y tests de cola. | Medición real con 1,000 timestamps y con radio activa. |
| P1 | `body.tex` § ISR, ~1157–1210 | ISR y trabajador se presentan como patrón parcial; falta una demo que instale ISR service, cree cola/tarea y configure entrada. | Explicación de límites y criterios de ISR; patrones e instrumentación documentados. | Proyecto GPIO-ISR completo, detección de rebotes y contraste bajo carga. |
| P1 | `body.tex` § WDT, ~1211–1246 | Ejemplo usa función marcador no definida y asume TWDT configurado; no muestra verificación de progreso. | § `sec:fw_rtos_practical`, precondiciones WDT, estados, faults. | Demostración real de TWDT configurado y reporte de watchdog. |
| P1 | `body.tex` instalación macOS/Linux, ~164–251 | `git clone` sin etiqueta fija puede tomar una rama cambiante, dificultando reproducir labs. | Selección explícita de v5.5.6 en guía ampliada y README. | Elegir/pinar la release oficial del próximo curso, fijar hashes de componentes. |
| P1 | `body.tex` § Hello World, ~1597–1616 | Referencia PowerShell con sintaxis de variable de entorno tipo CMD. | Cambio puntual a `$env:IDF_PATH`; recordatorio de copiar ejemplo fuera del árbol de IDF. | Validar en terminal Windows real. |
| P1 | `body.tex` § GPIO, ~741–915 | Pines reservados/strapping, USB-JTAG y flash/PSRAM requieren verificación por placa, no solo por SoC. | § `sec:fw_architecture` y Lab 0 exigen inventario de board y pinout. | Pin plan para las placas exactas del curso. |
| P1 | `body.tex` § SPI, ~1037–1065 | Solo inicialización, sin transacción, ownership, mode/CPOL/CPHA o retorno de reloj. | § `sec:fw_serial_engineering`, bus y sincronización. | Proyecto SPI con CS, sensor/SD, chequeos de reloj y DMA. |
| P1 | `body.tex` § Networking, ~1345–1475 | Seguridad solo mencionada, ejemplo de broker `mqtt://` podría copiarse fuera de red aislada. | § `sec:fw_net_reliable`, TLS, certificados, secretos y políticas de offline. | Provisioning real, test TLS/MQTT con certificados propios. |
| P1 | `body.tex` proyecto mínimo, ~649–740 | No hay fuente externa versionada y compilable que abarque pruebas de aplicación. | Cuatro proyectos `.c` con estructura CMake/README y anexos de código en el Handbook. | Compilar en ESP-IDF y añadir CI con runners/toolchain aprobados. |
| P2 | `body.tex` § SD, red y control | No hay esquema de trazabilidad (versión, timestamp, pérdida de muestra, estado) compartido. | Arquitectura de datos con validez, error code, secuencia y etiquetas. | Dataset de ensayo y análisis estadístico con placa. |
| P2 | `body.tex` § Introducción + figuras | Diagramas conceptuales, pero pocos diagramas de interacción entre tareas y física del hardware. | Tres nuevos esquemas TikZ: pipeline, I²C y ADC, más estado de red. | Capturas reales de monitor, analizador lógico y osciloscopio. |
| P2 | `main.tex` / estructura | Documento principalmente en `body.tex`, lo que dificulta futuras ediciones. | Adición modular y no destructiva de ocho archivos `supplements/*.tex`. | Eventual migración total a `chapters/` solo si el equipo lo aprueba. |
| P2 | Sin tests host | Cálculos no comprobados automáticamente y sin registro de entrada/salida. | `tools/firmware_calculations.py`, siete pruebas con `unittest`. | Integración continua y tests HIL. |
| P2 | § Referencias | Enlaces `stable` sin versión fija pueden mudar de API entre semestres. | Nuevas referencias a documentación v5.5.6 con advertencia de 6.1. | Auditoría de compatibilidad de APIs para la próxima release de curso. |

## Nuevas secciones (mapa de integración)

| Archivo nuevo | Sección | Qué aporta |
|---|---|---|
| `supplements/01_architecture_timing.tex` | 16 | Capas, pipeline físico/digital, deadline, utilización, jitter, DMA, estados y errores. |
| `supplements/02_serial_interfaces.tex` | 17 | Cálculo de pull-ups I²C, UART y throughput, SPI, RS-485, mediciones y errores. |
| `supplements/03_adc_acquisition.tex` | 18 | LSB, calibración ADC, antialiasing, RC y límites, promedios, incertidumbre. |
| `supplements/04_rtos_reliability.tex` | 19 | vTaskDelayUntil, queues, semáforos, WDT, prioridad, saturación, deadlines. |
| `supplements/05_networking_security.tex` | 20 | Eventos Wi-Fi, TCP framing, MQTT conectado, TLS y política de offline. |
| `supplements/06_storage_power_ota.tex` | 21 | NVS, SD, consumo de energía, brownout, OTA/rollback, seguridad. |
| `supplements/07_laboratory_workbook.tex` | 22 | Siete labs progresivos, objetivos, pasos, pruebas negativas y pauta 100 pts. |
| `supplements/08_validation_appendix.tex` | 23 | Matriz validación, 10 errores comunes, checklist, fuentes, listados C. |

## Proyectos complementarios

- `lab_projects/01_freertos_pipeline`: productor 20 ms, consumidor 80 ms, cola de capacidad fija, reporte de pérdida.
- `lab_projects/02_i2c_probe`: exploración de direcciones válidas de 7 bits y timeouts; requiere el sensor y pull-ups físicos.
- `lab_projects/03_adc_statistics`: 256 muestras, cálculo Welford, calibración cuando está soportada.
- `lab_projects/04_nvs_counter`: contador persistente, manejo del commit, sin borrar NVS automáticamente.
- `tools/firmware_calculations.py`: cálculos teóricos I²C, RC, cola, duty cycle y jitter.
- `tools/test_firmware_calculations.py`: 7 pruebas ejecutables en Python estándar.

## Recomendación para la siguiente iteración

La prioridad de laboratorio es convertir los ejemplos de red, SPI y SD en proyectos compilados probados contra **un hardware de referencia especificado**. Para una edición orientada a IoT/IIoT convendría después añadir un proyecto completo ESP32-S3 + BMI270/BME688 + MQTT + microSD, registro y tolerancia a fallas; DMA/ringbuffer y pruebas con datos de sensor; OTA con particiones realistas; CI y pruebas unitarias de componentes con mocks. No se afirma haber realizado ninguna de estas validaciones materiales en esta entrega.

## Fuentes técnicas de contraste

- https://release-notes.espressif.com/
- https://docs.espressif.com/projects/esp-idf/en/v5.5.6/esp32s3/
- https://docs.espressif.com/projects/esp-idf/en/v5.5.6/esp32s3/api-reference/peripherals/i2c.html
- https://docs.espressif.com/projects/esp-idf/en/v5.5.6/esp32s3/api-reference/protocols/mqtt.html
- https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32s3/api-reference/peripherals/adc_oneshot.html
- https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/
