# Modelos de sensor

Un **modelo de sensor** es lo que alimenta el sensor de un lab cuando el alumno elige «Modelo» en
vez del deslizador. Puede repetir una captura real, agregar el ruido y la deriva medidos al valor
que fija el alumno, dar la respuesta medida a un evento (un soplido, un golpecito) o interpolar una
relación medida (el campo magnético frente al ángulo). Los modelos son **datos**: una carpeta por
modelo, validada al arrancar, sin código nuevo.

El formato es el del contrato entre el banco de pruebas (la placa IM‑V2) y la plataforma. Por eso
los campos están en castellano: las entregas del banco se copian sin cambios.

| Qué | Dónde |
|---|---|
| Modelos de la guía | `packs/components/<sensor>/models/<id>/` |
| Calibraciones de cada chip | `packs/components/<sensor>/calibracion/<chip>.json` |
| Tiempos medidos de cada chip (Etapa 18) | `packs/components/<sensor>/timing/<chip>.json`; esquema y veredicto D2 en `packages/pack-schema/src/sensor-fidelity.ts`; tiempos en sim-core en `packages/sim-core/src/sensors/timing.ts` |
| Esquemas (zod y JSON Schema) | `packages/pack-schema/src/sensor-model.ts`, `packages/pack-schema/schema/{sensor-model,capture-meta,model-metrics,calibration}.schema.json` |
| Carga y validación en la web | `apps/web/src/platform/sensor-model-registry.ts` |
| Motor (los cuatro tipos, con semilla) | `packages/sim-core/src/sensors/model-engine.ts` |
| Ajuste y métricas (asistente) | `packages/sim-core/src/sensors/fit.ts`, `apps/web/src/features/model-wizard/` |
| Página de cada sensor con el asistente | `#/sensors/<sensor>` (hoy `bme688`, `bmi270`, `bmm350`) |

## 1. Los archivos de un modelo

```
packs/components/bme688/
├── calibracion/chip-a.json      la NVM del BME688 (o la OTP del BMM350) de un chip real
└── models/bme688-reposo-chip-a/
    ├── model.json               lo que la plataforma ejecuta
    ├── metricas.json            el modelo frente a capturas que no se usaron para ajustarlo
    └── data.csv                 solo en un modelo de reproducción (≤ 2 MB)
```

- La carpeta se llama como el `id` del modelo (minúsculas, dígitos y guiones), y `sensor` es el de
  la carpeta de arriba.
- Empieza `model.json` con `"$schema": "../../../../../packages/pack-schema/schema/sensor-model.schema.json"`:
  así tu editor lo valida mientras escribes.

### `model.json`

```json
{
  "formato": 1,
  "id": "bme688-reposo-chip-a",
  "sensor": "bme688",
  "tipo": "ruido-deriva",
  "nombre": { "es": "BME688 en reposo (IM-V2, chip A)", "en": "BME688 at rest (IM-V2, chip A)" },
  "descripcion": { "es": "…", "en": "…" },
  "origen": { "placa": "im-v2", "chip": "chip-a", "escenario": "reposo", "capturas": ["capturas/reposo/s01"], "autores": ["Nombre Apellido"], "licencia": "CC-BY-4.0" },
  "magnitudes": [{ "nombre": "temp", "unidad": "°C", "registro": "adc_temp" }],
  "calibracion": "calibracion/chip-a.json",
  "parametros": { "frecuencia_hz": 10, "magnitudes": { "temp": { "sesgo": 0, "ruido_blanco_sd": 0.012, "ar1_phi": 0.4, "paseo_aleatorio_sd": 0.0004 } } }
}
```

Las **magnitudes** llevan los nombres de los modelos de registros de sim-core
(`packages/sim-core/src/sensors/channels.ts`):

| Sensor | Magnitudes (unidad) | Registros crudos |
|---|---|---|
| `bme688` | `temp` (°C), `press` (hPa), `hum` (%RH), `gas` (ohm) | `adc_temp`, `adc_press`, `adc_hum`, `adc_gas`, `gas_range` |
| `bmi270` | `acc_x`, `acc_y`, `acc_z` (g), `gyr_x`, `gyr_y`, `gyr_z` (dps) | — |
| `bmm350` | `mag_x`, `mag_y`, `mag_z` (µT), `temp` (°C) | `mag_x_raw`…, `temp_raw` |

| `tipo` | Qué hace | `parametros` |
|---|---|---|
| `reproduccion` | Repite una captura, en bucle | `{ "archivo": "data.csv", "columnas": [...], "bucle": true }` |
| `ruido-deriva` | El valor del alumno, más el sesgo, el ruido AR(1) y el paseo aleatorio medidos | Por magnitud: `sesgo`, `ruido_blanco_sd`, `ar1_phi`, `paseo_aleatorio_sd`, `coef_temperatura`? (y `temp_ref_c`?) |
| `respuesta` | La respuesta a un evento, sumada al valor del alumno | Por magnitud: `forma` (`primer-orden`, `segundo-orden`, `impulso`), `ganancia`, `tau_s`, `zeta`?, `retardo_s`?, `duracion_s`? |
| `tabla` | Una relación medida, interpolada linealmente | `{ "entrada": { "nombre", "unidad", "min"?, "max"?, "ciclica"? }, "puntos": [[x, y₁, y₂…], …] }` |

Detalles que no están en el contrato (los agrega la plataforma; todos son opcionales):

- **Forma de los parámetros.** `ruido-deriva` y `respuesta` aceptan:
  - la forma del contrato (cada magnitud en la raíz de `parametros`);
  - o `{ "frecuencia_hz"|"evento": …, "magnitudes": { … } }`, que deja junto a las magnitudes la frecuencia de muestreo de un AR(1) y el evento al que responde el modelo.
- **`ruido_blanco_sd`** es la desviación estándar del ruido tal como se ve en una captura quieta. El motor escala la innovación por √(1 − φ²) para que el resultado tenga esa desviación.
- **`magnitudes[].columna`:** la columna de `data.csv` con el valor convertido. Por omisión es el nombre de la magnitud, o la primera columna `<nombre>_…`.
- **`origen.escenario`:** el escenario (§5.1 del contrato). Sin él, sale de la ruta de la primera captura.
- **`respuesta.duracion_s`:** cuánto dura el estímulo. Sin ella, el estímulo queda encendido (un escalón).
- **`tabla.entrada.min`, `max` y `ciclica`:** el rango del deslizador, y si da la vuelta (un ángulo).
- **`sintetico: true`:** marca un modelo inventado por la plataforma. La interfaz lo dice con una etiqueta y «(sintético)» en el nombre.

### `metricas.json` (contrato §5.5)

```json
{ "validado_con": ["capturas/reposo/s02"], "por_magnitud": { "temp": { "error_medio": 0.001, "rmse": 0.014, "razon_sd": 0.97, "razon_allan_1s": 1.05 } }, "veredicto": "bueno", "notas": "…" }
```

El veredicto (`bueno`, `aceptable`, `pobre`) aparece en la ficha del modelo. Sin `metricas.json`,
la ficha dice «sin validar».

### `calibracion/<chip>.json` (formato 1, decisión D1, Etapa 18)

Los coeficientes del chip real: los bytes que el driver lee al arrancar, y lo que significan.

```json
{
  "formato": 1, "sensor": "bme688", "chip": "chip-a", "fuente": "nvm",
  "crudo": [{ "inicio": "0x8A", "ancho_bits": 8, "hex": "77 64 03 …" }, { "inicio": "0xE1", "ancho_bits": 8, "hex": "…" }],
  "coeficientes": { "t1": 26213, "t2": 26468, "t3": 3, "…": 0 },
  "licencia": "CC-BY-4.0", "atribucion": "Medido por Luciano Radrigan en una IM-V2 de InertialMetrics"
}
```

- `fuente`: `nvm` (BME688, bloques de 8 bits) u `otp` (BMM350, palabras de 16 bits). Lo exige el
  esquema.
- `crudo`: los bloques leídos, en hexadecimal, con su dirección inicial. Es lo que la plataforma
  escribe en el modelo de registros.
- `coeficientes`: con los nombres de sim-core (`t1`…, `resHeatVal`; en el BMM350 `offset_x`,
  `sens_x`, `tco_x`…). Una prueba comprueba que salgan de decodificar `crudo`.

Un modelo con registros crudos (`registro` en sus magnitudes) de un sensor calibrado necesita su
calibración. Con ella, la plataforma escribe esos bytes en el modelo de registros
(`setCalibration`/`setOtp`), y el driver del alumno lee exactamente lo que leería de ese chip.

### `timing/<chip>.json` (formato 2, Etapa 18)

Los tiempos que el banco midió en el chip. Cada paso lleva:

- `id`: por ejemplo `reset_a_respuesta` o `medicion_forzada_con_calentador`;
- `mediana_ms`, `p10_ms` y `p90_ms`;
- `nack`: si el chip no responde durante el paso;
- `borra_al_leer`: si el dato listo se borra al leer;
- las condiciones de la medición: `bus_hz`, ODR y calefactor.

Se valida con `SensorTimingSchema` (pack-schema). sim-core trae esos valores como predeterminados
(`MEASURED_TIMING`), y una prueba comprueba que sean iguales a los archivos. Qué hace cada paso en la
simulación: [fidelidad.md](fidelidad.md).

### Veredicto (decisión D2, Etapa 18)

`sensor-fidelity.ts` (pack-schema) lo calcula; el banco usa las mismas reglas (`contrato_v2.py`):

- **Conversión con calibración:** bueno si es exacta o difiere en 1 LSB como máximo.
- **Modelos estadísticos:** bueno si se cumplen las tres condiciones:
  - |error_medio| ≤ 0,1 · sd_real;
  - razon_sd entre 0,8 y 1,25;
  - en la IMU, razon_allan_1s entre 0,7 y 1,4.

  Aceptable con el doble de margen (0,2 · sd_real; 0,6–1,5; 0,4–1,8). Si no, pobre. Por eso
  `metricas.json` guarda ahora `sd_real` por magnitud.
- **Tiempos:** bueno dentro de ±10 % de la mediana medida; aceptable dentro de ±25 %.

Con D2, `bmi270-quieto-chip-a` y su reproducción bajaron de bueno a pobre (en acc_x el error medio
supera 0,2 · sd_real), y `bmm350-quieto-chip-a` de aceptable a pobre.

### Veredicto en reposo (decisión D2.1, Etapa 21.1)

En un escenario en reposo (`quieto`, `reposo`), el error medio compara la media de dos sesiones
distintas contra el ruido de la segunda, que es muy chico. Un corrimiento del offset del chip menor
que su propio ruido especificado bastaba para dejar pobre un modelo bueno. Por eso:

- cada sensor puede declarar `tolerancias_reposo` en su `module.json`, por magnitud. Cada una lleva
  `valor`, `unidad`, `cita` (documento, revisión, tabla y página de la hoja de datos oficial) y
  `como_se_calculo` (qué cifra es y en qué difieren sus condiciones de las de las capturas);
- en esos escenarios, bueno si |error_medio| ≤ max(0,1 · sd_real, tolerancia); aceptable con el doble
  de las dos; las razones de SD y de Allan no cambian;
- sin tolerancia declarada, o fuera del reposo, rige D2 tal cual.

Las tolerancias de hoy, todas cifras típicas de Bosch Sensortec:

| Sensor | Magnitudes | Tolerancia | De dónde |
|---|---|---|---|
| BMI270 | acc_x, acc_y, acc_z | 1,06 mg | ruido RMS a ODR 100 Hz, normal filter mode (Table 8) |
| BMI270 | gyr_x, gyr_y, gyr_z | 62,0 mdps | ruido RMS a ODR 100 Hz, normal mode (Table 11) |
| BMM350 | mag_x, mag_y | 0,19 µT | ruido RMS a 100 Hz, promedio de 2 (Table 3) |
| BMM350 | mag_z | 0,45 µT | ruido RMS a 100 Hz, promedio de 2 (Table 3) |
| BME688 | temp | 0,005 °C | ruido RMS (Table 10) |
| BME688 | press | 0,12 hPa | exactitud relativa (Table 9) |
| BME688 | hum | 0,01 %RH | ruido RMS (Table 8) |

La temperatura del BMM350 no tiene tolerancia: la hoja no da una cifra de ruido ni de exactitud para
ella.

Los seis modelos medidos, antes y después:

| Modelo | D2 | D2.1 | Qué lo deja pobre |
|---|---|---|---|
| `bmi270-quieto-chip-a` | pobre | **bueno** | — (acc_x: 0,90 mg de error, bajo 1,06 mg) |
| `bmi270-quieto-reproduccion-chip-a` | pobre | **bueno** | — |
| `bmm350-quieto-chip-a` | pobre | pobre | mag_x y mag_z (2,8 µT de error), temp |
| `bmm350-quieto-reproduccion-chip-a` | pobre | pobre | mag_z, temp |
| `bme688-reposo-chip-a` | pobre | pobre | razon_sd de temp (3,4), press y hum |
| `bme688-reposo-reproduccion-chip-a` | pobre | pobre | razon_sd de temp y hum, error de press |

El asistente de modelos usa las mismas reglas: D2 en `ruido-deriva` y `reproduccion` (Etapa 20.8),
D2.1 cuando además el escenario es de reposo y el sensor tiene tolerancias. Los modelos `respuesta` y
`tabla` siguen con su criterio provisional (abajo).

### Licencia (decisión D3)

Los datos medidos en la IM-V2 van con CC-BY-4.0 y la atribución «Medido por Luciano Radrigan en una
IM-V2 de InertialMetrics». La llevan `meta.json` (capturas), `model.json` (`origen.atribucion`), las
calibraciones y los tiempos. No se copia texto de hojas de datos.

## 2. Cómo se comprueban

`validateSensorModel` (pack-schema) revisa cada modelo al arrancar la web y en `make check`
(`sensor-model-registry.test.ts`). Cada problema tiene un código y un mensaje en/es:

| Código | Qué |
|---|---|
| `schema` | El JSON no cumple el esquema |
| `id-folder`, `sensor-folder` | El `id` o el `sensor` no coinciden con las carpetas |
| `unknown-sensor` | El sensor no está en el catálogo (`packs/components`) |
| `no-register-model` | El sensor no tiene modelo de registros en sim-core |
| `unknown-magnitude`, `wrong-unit`, `unknown-register` | Una magnitud, una unidad o un registro que el sensor no tiene |
| `calibration-missing`, `calibration-invalid`, `calibration-other-chip`, `calibration-unused` | La calibración falta, no es válida, es de otro chip o sobra |
| `license-not-spdx` | La licencia no es uno de los identificadores SPDX aceptados (`SPDX_LICENSES`) |
| `author-email` | Un autor con «@»: solo van nombres |
| `csv-missing`, `csv-too-large`, `csv-no-time`, `csv-column-missing`, `csv-not-numeric`, `csv-time-backwards` | El `data.csv` de una reproducción falta, pasa de 2 MB, no empieza con `t_s`, no tiene las columnas declaradas, tiene celdas no numéricas o un tiempo que retrocede |
| `params-missing`, `params-unknown`, `table-width`, `table-not-rising` | Parámetros que faltan o sobran; filas de la tabla de otro ancho; x que no crece |
| `metrics-invalid`, `metrics-unknown` | `metricas.json` inválido, o con una magnitud que el modelo no tiene |

Un modelo inválido detiene la carga de la web con el mensaje: nunca se publica a medias.

## 3. Cómo los usa la plataforma

- **Labs con deslizador de sensor** (las Pi, y los labs SEN de la ESP32 con el driver en
  WebAssembly): el selector Manual / Modelo muestra:
  - la ficha (placa, chip, escenario, autores, licencia, veredicto, la etiqueta de sintético);
  - Reproducir, Pausar y Volver a empezar;
  - el botón del evento de un modelo de respuesta;
  - un gráfico en vivo.
- **Proyectos IoT:** un nodo virtual puede publicar desde un modelo.
- **Pasos guiados:** un paso fija un modelo y su semilla (`GuidedStep.sensorModel`), para que su comprobación vea siempre los mismos datos.
- **Semillas:** toda aleatoriedad sale de una semilla (mulberry32). La misma semilla da la misma secuencia: las pruebas son repetibles.

## 4. Agregar un modelo propio

### Con el asistente (`#/sensors/<sensor>`)

1. **La captura.** Sube un `data.csv`:
   - UTF‑8, separado por comas y con encabezado;
   - la primera columna es `t_s` (segundos desde el inicio);
   - hasta 2 MB.
2. **Qué es.** Completa los datos de `meta.json`:
   - escenario, placa y chip, con nombres neutros (`chip-a`);
   - fecha ISO 8601 con desfase y condiciones;
   - autores (solo nombres) y licencia SPDX.
3. **El tipo.** Elige el tipo y qué columna da cada magnitud. El navegador ajusta los parámetros:
   - `ruido-deriva`: trabaja con las diferencias de una muestra a la siguiente, que una deriva lenta casi no toca. Para un AR(1) de desviación s y correlación φ, var(Δ) = 2s²(1 − φ), y la correlación de las diferencias es (φ − 1)/2. El paseo aleatorio es lo que la desviación de Allan a un τ largo tiene por encima de ese ruido. El `sesgo` queda en 0, porque una captura sola no sabe el valor verdadero.
   - `respuesta`: el evento empieza donde la señal se aleja del nivel inicial más de 4 veces su ruido. Después, una búsqueda en grilla de `tau_s` y `duracion_s`, con la ganancia por mínimos cuadrados.
   - `tabla`: la salida promediada en 12 tramos iguales de la entrada.
   - `reproduccion`: la captura misma.
4. **La validación.** Se separa una parte de la captura que el ajuste no usa:
   - en `ruido-deriva` y `reproduccion`, el último 30 % (no visto en el tiempo);
   - en `respuesta` y `tabla`, una de cada tres muestras, repartidas por toda la captura.

   El asistente muestra las métricas del contrato, el veredicto y el gráfico real frente a modelo.
   - La razón de Allan a 1 s solo se calcula si la parte separada dura al menos 30 s: con menos, varía ±30 % entre dos corridas del mismo ruido.
   - El veredicto de `ruido-deriva` y `reproduccion` es el de D2, o el de D2.1 en reposo (arriba); el
     asistente dice cuál usó.
   - El de `respuesta` y `tabla` es **provisional**: D2 no los cubre. RMSE de hasta 30 % de la
     desviación medida = bueno; hasta 60 % = aceptable.
5. **Guardar o exportar.**
   - «Guardar en este navegador» deja el modelo en `localStorage` (`firmlab-sensor-models`), y viaja en el archivo de avance. Las capturas de más de 512 KB no se guardan; el modelo sí.
   - «Exportar (.zip)» entrega la carpeta con el formato de entrega del contrato, con `validacion.png`:

```
<sensor>/
├── capturas/<escenario>/s01/{meta.json, data.csv}
└── modelos/<id>/{model.json, metricas.json, data.csv (solo reproducción), validacion.png}
```

El asistente **rechaza** todo lo que parezca una dirección MAC, una dirección IP o un correo: en
el encabezado o las celdas del CSV, en las condiciones, en la placa y el chip, o en los autores.

### Al repositorio

1. Copia `modelos/<id>/` a `packs/components/<sensor>/models/<id>/`. Si el modelo usa registros
   crudos, copia también `calibracion/<chip>.json` a `packs/components/<sensor>/calibracion/`.
   Las capturas (`capturas/`) quedan en la entrega del banco: el repo guarda solo modelos.
2. Revisa:
   - que `nombre` y `descripcion` estén en los dos idiomas (el asistente pone el mismo texto en ambos);
   - que la licencia permita redistribuir los datos;
   - que no haya nada que identifique un equipo o una persona.
3. `make check`. La prueba del registro valida el modelo con los mismos códigos de §2. En la web,
   el modelo aparece solo en el selector de los labs y en `#/sensors/<sensor>`.
4. Si los datos son de terceros, agrega su fila a `THIRD_PARTY_NOTICES.md`.

## 5. Los modelos sintéticos

Mientras no lleguen las capturas del banco, cada sensor tiene cuatro modelos inventados, uno por
tipo, generados por `tools/sensor-models/synthetic.ts` (`node tools/sensor-models/synthetic.ts`).
También hay una calibración `chip-sintetico` para el BME688 y el BMM350. Llevan
`"sintetico": true`, autor «FirmLab» y licencia CC0‑1.0. Cuando haya modelos medidos, los
sintéticos pueden quedarse como ejemplo o borrarse: ninguna lección depende de ellos, salvo el
paso «capture» de RPI-BME, que fija `bme688-reproduccion-sintetico`.
