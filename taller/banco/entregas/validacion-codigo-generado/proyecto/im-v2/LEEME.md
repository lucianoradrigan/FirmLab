# IM-V2 — «IM-V2 sensores»

Generado por FirmLab a partir del proyecto: placas, piezas, cableado y red. Los pines salen del
cableado; si cambias un cable en FirmLab, vuelve a generar. Lo que escribiste tú en el proyecto
no se toca: FirmLab te muestra las diferencias y tú decides qué tomar.

## Compilar y cargar

Proyecto **ESP-IDF 5.5** (`idf.py`). Con ESP-IDF instalado (o en Docker con `espressif/idf:v5.5.5`):

```sh
idf.py set-target esp32s3
idf.py build
idf.py -p /dev/ttyACM0 flash monitor   # en Windows, COM3 o el que sea
```

Los bloques de la biblioteca de FirmLab están en `components/`; ESP-IDF los encuentra solo.

## Qué hay

- `main/app_main.c`: el programa, comentado.
- BME688 gas, pressure, temperature and humidity: SDA → SDA, SCL → SCL, I²C 0x76.
- BMI270 accelerometer and gyroscope: SDx → SDA, SCx → SCL, I²C 0x68.
- BMM350 magnetometer: SDA → SDA, SCL → SCL, I²C 0x14.
- Bloques de la biblioteca: `firmlab-i2c`, `bme688`, `bmi270`, `bmm350` (MIT; los adaptados conservan su crédito en el encabezado).

## Simular

En FirmLab, los drivers de los sensores de este proyecto corren en WebAssembly (labs SEN‑01…05) contra los modelos medidos; la red, en la simulación de Proyectos.
