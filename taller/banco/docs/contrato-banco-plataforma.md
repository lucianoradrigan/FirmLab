# Contrato entre las dos sesiones: Banco IM‑V2 ↔ Plataforma FirmLab (v2.1)

> **v2.1 (2026-12-17, Etapa 21.1):** veredicto en reposo (D2.1, §5.8): en `quieto` y `reposo`, el error medio puede llegar a la tolerancia de la hoja de datos del sensor. Las tolerancias viven en FirmLab (`packs/components/<sensor>/module.json`, `tolerancias_reposo`), y el banco tiene una copia en `herramientas/tolerancias_reposo.json`. Ninguna otra regla cambia.

> **v2 (2026-12-15, Etapa 18.2):** calibración v1 (D1), criterio de veredicto (D2), archivo de tiempos (§5.6) y licencia de los datos (D3), con las decisiones que aprobó el dueño. La v1 queda en `contrato-banco-plataforma-v1.md`. Lo revisa `firmlab-banco/herramientas/validar_entrega.py`; los esquemas están en FirmLab, `packages/pack-schema` (`calibration.schema.json`, `sensor-timing.schema.json`).

> Lo leen **las dos** sesiones de Claude Code antes de empezar. Define qué produce el Banco, en qué formato, y qué hace con eso la Plataforma. Si una sesión necesita cambiar algo de este contrato, **no lo cambia sola**: lo anota en su informe y el dueño decide.

---

## 1. Plan general

| Parte | Quién | Dónde trabaja | Supervisión | Qué produce |
|---|---|---|---|---|
| **A. Plataforma** (Etapa 17) | Claude Code 1 | El repo FirmLab, rama `etapa-17` | Puede ir sola | Formato y motor de modelos de sensor, interfaz para usarlos, drivers de la ESP32 corriendo en el navegador, arreglos pendientes |
| **B. Banco IM‑V2** | Claude Code 2 | Un repo local aparte, `firmlab-banco/` | **Con el dueño presente** (conecta la placa y hace los movimientos) | Ficha de la placa IM‑V2, calibraciones, capturas reales y modelos de sensor (regresores) |
| **C. Integración** (Etapa 18) | Una sesión, después de A y B | FirmLab | Puede ir sola | La IM‑V2 como placa, los modelos reales en la interfaz y labs guiados con datos reales |

A y B corren **al mismo tiempo**. C se escribe cuando las dos terminen, con sus informes.

**Regla de oro:** B **nunca** modifica el repo FirmLab, y A **nunca** toca la placa ni los puertos USB. Lo único que comparten es la carpeta `firmlab-banco/entregas/`, que A solo lee (y recién en la Parte C).

---

## 2. Convivencia en el mismo computador

- **Puertos USB (`/dev/ttyACM*`, `/dev/ttyUSB*`):** solo B.
- **Puertos de red:** A usa 5180, 8000 y 8001. B no los usa.
- **Contenedores:** los de B llevan el prefijo `banco-`. Ninguna sesión detiene contenedores de la otra.
- **CPU:** las compilaciones de ESP‑IDF de B y `make check` de A compiten por la CPU, y eso es lo que hace que algunas pruebas de A se pasen del tiempo límite. Si una prueba de A falla por tiempo, A la vuelve a correr sola antes de concluir nada.
- **Sin sudo en ninguna de las dos.** Si hace falta permiso sobre el USB (grupo `dialout`), lo hace el dueño.

---

## 3. Estructura de `firmlab-banco/`

```
firmlab-banco/                  repo git local (no se sube sin permiso del dueño)
├── vendor/firmlab/             clon de FirmLab fijo en el commit 42c3522 (solo lectura)
├── firmware/                   firmware de captura y de diagnóstico de la IM‑V2
├── herramientas/               scripts de captura, ajuste y validación (Python)
├── crudo/                      datos crudos grandes (NO se entregan; en .gitignore si pesan)
└── entregas/                   lo que la Parte C va a incorporar
    ├── placas/im-v2/
    └── sensores/<sensor>/
```

---

## 4. Entrega de la placa: `entregas/placas/im-v2/`

Un **borrador de kit de placa** con el formato de `docs/board-kit.md` de FirmLab, más lo verificado en el hardware:

```
im-v2/
├── board.json            "type": "custom", "mcu": "esp32s3", formato kit 1
├── pins.csv              una línea por pin físico
├── images/top.png        ≥ 1200 px en el lado largo (foto del dueño o render del diseño)
├── images/bottom.png     opcional
├── models/board.step     el STEP exportado del diseño, si existe (la conversión a GLB la hace C)
├── docs/                 solo lo que se pueda compartir (el esquemático, si el dueño lo autoriza)
├── verificacion.json     qué se comprobó en la placa real (§4.1)
└── FALTANTES.md          lo que no se pudo obtener o confirmar, y quién lo tiene que dar
```

- `authors`: **solo nombres**, sin correos.
- Cada pin y cada componente del `onboard[]` dice de dónde salió el dato: el diseño, el esquemático, el firmware de Nebula (`board_pinout.h`) o una prueba en la placa. Lo que solo viene del firmware y no se probó queda como «por confirmar» en `FALTANTES.md`.

### 4.1 `verificacion.json`

```json
{
  "fecha": "2026-12-14",
  "chip": { "modelo": "ESP32-S3", "revision": "v0.2", "flash_mb": 16, "psram_mb": 8 },
  "usb": { "vid": "303a", "pid": "1001", "tipo": "usb-serial-jtag nativo" },
  "i2c": [ { "direccion": "0x77", "chip_id": "0x61", "componente": "bme688" } ],
  "pruebas": [ { "que": "LED en GPIO…", "como": "parpadeo, confirmado por el dueño", "resultado": "ok" } ]
}
```

Los valores de este ejemplo son ilustrativos: van los que se midan. **Sin MAC** ni ningún identificador único del equipo.

---

## 5. Entrega de sensores: `entregas/sensores/<sensor>/`

`<sensor>` es el id del catálogo de FirmLab: `bme688`, `bmi270`, `bmm350`.

```
bme688/
├── calibracion/chip-a.json        lo leído del chip real (NVM del BME688, OTP del BMM350), §5.7
├── tiempos/chip-a.json            cuánto tarda cada paso en el chip real, §5.6
├── capturas/<escenario>/<sesion>/
│   ├── meta.json                  §5.2
│   └── data.csv                   §5.3
└── modelos/<modelo-id>/
    ├── model.json                 §5.4
    ├── data.csv                   solo si el modelo es de reproducción (≤ 2 MB)
    ├── metricas.json              §5.5
    └── validacion.png             real frente a modelo, para que el dueño lo mire
```

- `chip-a`, `chip-b`…: nombres neutros para cada chip físico. Nada de números de serie ni MAC.
- **Todo dato de captura guarda dos cosas: los registros crudos y el valor convertido** (por ejemplo, `adc_temp` y `temp_c`). Con los registros crudos y la calibración del chip, la plataforma puede entregarle al driver del alumno exactamente lo que leería del chip real.

### 5.1 Escenarios (ids fijos)

| Sensor | Escenarios mínimos |
|---|---|
| bme688 | `reposo` (≥ 10 min), `encendido-frio` (los primeros 10 min tras conectar), `soplido` (5 repeticiones), `mano-encima` (calor), `ventilacion` (aire en movimiento) |
| bmi270 | `quieto` (≥ 20 min sobre la mesa, para ruido, sesgo y Allan), `seis-caras` (cada cara hacia arriba, 30 s cada una), `giro-x` / `giro-y` / `giro-z` (vuelta lenta de 360°), `agitar`, `golpecito`, `vibracion` (sobre algo que vibre) |
| bmm350 | `quieto`, `giro-horizontal` (vuelta completa sobre la mesa, para la brújula), `iman-cerca`, `cerca-notebook` |

Se pueden agregar escenarios nuevos; su id va en minúsculas con guiones y se describe en `meta.json`.

### 5.2 `meta.json` de una captura

```json
{
  "formato": 1,
  "sensor": "bmi270",
  "escenario": "quieto",
  "chip": "chip-a",
  "placa": "im-v2",
  "fecha": "2026-12-14T10:30:00-03:00",
  "duracion_s": 1200,
  "frecuencia_hz": 100,
  "config": { "acc_rango_g": 8, "gyr_rango_dps": 500, "odr_hz": 100 },
  "condiciones": "sobre la mesa de madera, sin vibración, ~22 °C",
  "autores": ["Luciano Radrigan"],
  "licencia": "CC-BY-4.0",
  "columnas": { "t_s": "s", "acc_x_raw": "LSB", "acc_x_g": "g" }
}
```

### 5.3 `data.csv`

UTF‑8, separado por comas, con encabezado. La primera columna es `t_s`: segundos desde el inicio, según el reloj de la placa. Si hay hueco o pérdida de muestras, se anota en `meta.json` (`"huecos": [...]`), nunca se rellena.

### 5.4 `model.json` (lo que la Plataforma ejecuta)

Solo cuatro tipos de modelo, todos evaluables en JavaScript sin bibliotecas de ML:

```json
{
  "formato": 1,
  "id": "bmi270-quieto-chip-a",
  "sensor": "bmi270",
  "tipo": "ruido-deriva",
  "nombre": { "es": "BMI270 quieto (IM‑V2, chip A)", "en": "BMI270 at rest (IM‑V2, chip A)" },
  "descripcion": { "es": "…", "en": "…" },
  "origen": { "placa": "im-v2", "chip": "chip-a", "capturas": ["capturas/quieto/s01"], "autores": ["Luciano Radrigan"], "licencia": "CC-BY-4.0" },
  "magnitudes": [
    { "nombre": "acc_x", "unidad": "g", "registro": "acc_x_raw", "escala_lsb_por_unidad": 4096 }
  ],
  "calibracion": null,
  "parametros": { }
}
```

| `tipo` | Qué hace | `parametros` |
|---|---|---|
| `reproduccion` | Repite una captura real, en bucle | `{ "archivo": "data.csv", "columnas": [...], "bucle": true }` |
| `ruido-deriva` | El valor que fija el alumno, más el ruido y la deriva medidos | por magnitud: `sesgo`, `ruido_blanco_sd`, `ar1_phi` (correlación de una muestra a la siguiente), `paseo_aleatorio_sd` (deriva por √s), `coef_temperatura` opcional |
| `respuesta` | La respuesta a un evento: soplido, calor, golpe | `{ "forma": "primer-orden" \| "segundo-orden" \| "impulso", "ganancia", "tau_s", "zeta"?, "retardo_s"? }`, por magnitud |
| `tabla` | Una relación medida, interpolada linealmente (por ejemplo, ángulo → campo magnético en el giro horizontal) | `{ "entrada": {...}, "puntos": [[x, y], ...] }` |

- `calibracion`: la ruta a `calibracion/chip-x.json` cuando el sensor la tiene (BME688, BMM350). La plataforma la usa para convertir valores a registros crudos, como hace hoy `sim-core` con una calibración inventada.
- Toda aleatoriedad usa una **semilla**, para que las pruebas sean repetibles.

### 5.5 `metricas.json`

La comparación con capturas que **no** se usaron para ajustar el modelo:

```json
{
  "validado_con": ["capturas/quieto/s02"],
  "por_magnitud": {
    "acc_x": { "error_medio": 0.0004, "rmse": 0.0021, "razon_sd": 0.97, "razon_allan_1s": 1.05 }
  },
  "veredicto": "bueno",
  "notas": "…"
}
```

`veredicto` vale `bueno`, `aceptable` o `pobre`. **v2:** cada magnitud lleva además `sd_real`, la desviación estándar de los datos reales de validación (en el mismo tramo con que se comparó el modelo), y el veredicto sale del criterio D2 (§5.8). `herramientas/recalcular_veredicto.py` lo recalcula sin tocar las demás métricas.

---

### 5.6 `tiempos/<chip>.json` (v2, formato 2)

Cuánto tarda cada paso en el chip real, para que la simulación lo repita: un driver sin esperas tiene que fallar en FirmLab igual que en la placa. Lo escribe `herramientas/resumir_tiempos.py` desde el log del comando `tiempos` del diagnóstico. La Parte C lo copia a `packs/components/<sensor>/timing/<chip>.json`.

```json
{
  "formato": 2, "sensor": "bmi270", "chip": "chip-a", "placa": "im-v2", "fecha": "…", "metodo": "…",
  "pasos": [
    { "id": "reset_a_respuesta", "que": "…", "mediana_ms": 1.816, "p10_ms": 1.799, "p90_ms": 1.828,
      "min_ms": 1.695, "max_ms": 1.829, "n": 10, "condiciones": { "bus_hz": 400000 },
      "nack": true, "lecturas_sin_ack": { "min": 9, "max": 10 }, "borra_al_leer": false }
  ],
  "autores": ["Luciano Radrigan"], "licencia": "CC-BY-4.0", "atribucion": "Medido por Luciano Radrigan en una IM-V2 de InertialMetrics"
}
```

- `nack`: el chip no responde a su dirección mientras dura el paso (después de un reinicio).
- `borra_al_leer`: el aviso de dato listo vuelve a 0 al leer los datos (pasos de período).
- `condiciones`: siempre `bus_hz`; además `odr_hz`, `calefactor_c`, `calefactor_ms` o `config` cuando importan.
- p10 y p90 interpolan entre las muestras ordenadas.
- Ids que usa la simulación: `reset_a_respuesta`; BMI270 `init_ok`, `subida_config`, `primer_dato_acc`, `primer_dato_gyr`, `periodo_drdy`; BME688 `medicion_forzada_con_calentador`, `medicion_forzada_sin_calentador`; BMM350 `otp_palabra`, `bit_reset`, `flux_guide_reset`, `normal_a_drdy`, `periodo_drdy`. Se pueden agregar otros.

### 5.7 Calibración v1 (D1): `calibracion/<chip>.json`

```json
{
  "formato": 1, "sensor": "bme688", "chip": "chip-a", "fuente": "nvm",
  "metodo": "NVM del chip real, leída con firmware/captura del banco el 2026-12-14…",
  "crudo": [ { "inicio": "0x8a", "ancho_bits": 8, "hex": "77 64 03 20 …" } ],
  "coeficientes": { "t1": 26042, "t2": 25719, "…": 0 },
  "autores": ["Luciano Radrigan"], "licencia": "CC-BY-4.0", "atribucion": "…"
}
```

- `fuente`: `"nvm"` (bloques de 8 bits, bytes de registros) u `"otp"` (bloques de 16 bits, palabras de la OTP, byte alto primero).
- `crudo`: los valores tal como se leyeron, en hex, con la dirección inicial de cada tramo seguido, para poder volver a decodificarlos. La plataforma le sirve eso al driver.
- `coeficientes`: decodificados con los nombres del driver y de sim-core: `t1`…`g3`, `resHeatVal` y `resHeatRange` en el BME688; `offset_x`…`offset_t`, `sens_x`…`sens_t`, `tco_*`, `tcs_*`, `dut_t0`, `cross_xy`, `cross_yx`, `cross_zx` y `cross_zy` en el BMM350. Tienen que salir del crudo; el validador y una prueba de FirmLab lo comprueban.
- Lo entregado en el formato anterior (`registros`, `otp`) se convierte sin perder datos con `herramientas/contrato_v2.py convertir`.

### 5.8 Veredicto v1 (D2, con D2.1 en reposo), igual para todos los modelos

| Qué | Bueno | Aceptable | Pobre |
|---|---|---|---|
| **Conversión con calibración** (BME688, BMM350) | coincide exacto con la placa o dentro de 1 LSB | — | más de 1 LSB |
| **Modelo estadístico** (ruido-deriva, reproducción), por magnitud | `|error_medio| ≤ 0,1·sd_real`, `razon_sd` 0,8–1,25 y, en el IMU, `razon_allan_1s` 0,7–1,4 | el doble de cada margen: `0,2·sd_real`, 0,6–1,5 y 0,4–1,8 | lo demás |
| **Tiempos**, por paso | la mediana simulada a ±10 % de la medida | a ±25 % | lo demás |

El veredicto de un modelo es el de su peor magnitud. Una razón que falta no se juzga.

**D2.1 (v2.1), en reposo.** En los escenarios `quieto` y `reposo`, la cota del error medio de un modelo estadístico es `max(0,1·sd_real, tolerancia)`, y la de aceptable el doble. `tolerancia` es la cifra de la hoja de datos oficial que el sensor declara para esa magnitud. Cada una lleva su cita (documento, revisión, tabla, página) y cómo se eligió. Sin tolerancia declarada, o fuera del reposo, rige D2 tal cual. Las razones de SD y de Allan no cambian.

El motivo: en reposo, el error medio compara la media de dos sesiones distintas con el ruido de la segunda, que es muy chico. Un corrimiento del offset menor que el ruido especificado del chip dejaba pobre a un modelo bueno: los dos del BMI270 (acc_x se movió 0,9 mg; la hoja da 1,06 mg de ruido). Con D2.1 los dos quedan buenos. Los del BMM350 y el BME688 siguen pobres, por razones que D2.1 no toca.

### 5.9 Licencia de los datos y modelos (D3)

**CC‑BY‑4.0**, con la atribución «Medido por Luciano Radrigan en una IM‑V2 de InertialMetrics» (`atribucion` en el `meta.json` de cada captura, en `origen` de cada modelo, en la calibración y en los tiempos). Sin textos del datasheet.

---

## 6. Qué hace la Parte C con esto (resumen para las dos sesiones)

1. `entregas/placas/im-v2/` → `packs/boards/im-v2/`: la placa como kit `custom`, con el STEP convertido a GLB (`tools/board3d/`), anclas y sensores en `onboard[]`, y la imagen 3D en la portada y en Placas.
2. `entregas/sensores/*/modelos/` → `packs/components/<sensor>/models/`: los modelos reales, elegibles en la interfaz, con su procedencia y sus métricas a la vista.
3. Labs guiados de sensores con datos reales: «tu driver leyendo lo que midió un BMI270 de verdad».

La Parte A deja todo preparado para que ese paso sea solo copiar, validar y enlazar.
