# Progreso de la Fase 1 (modelos 3D)

| Tarea | Estado | Notas |
|---|---|---|
| R.0 Preparación | ✅ | Repo, clon de FirmLab en `ee8521f` (origin/main), imagen `banco-blender:4.5` (4.5.18 LTS, SHA-256 verificado), herramientas de Node, visor en 5293 |
| R.1 Inventario | ✅ | `INVENTARIO.md`; 48 capturas del antes en `entregas/capturas/antes/` (6 placas × 4 ángulos × 2 temas) y FPS |
| R.2 Guía de estilo | ✅ | `estilo/guia.md` (colores con fuente o «por verificar», biblioteca PBR, presupuestos), `estilo/materiales.json` |
| R.3 Script genérico | ✅ | `scripts/redisenar.py` (en Blender), `restaurar.py`, `validar.py`, `metricas.py`, `placa.sh`; horneado reutilizable (`FM_REUSAR=1`) |
| R.4 IM-V2 | ✅ | Máscara azul, ENIG, metales, bornes y JST; 3 iteraciones en el visor; 0 piezas sin clasificar; `entregas/im-v2/` |
| R.5 Uno, Zero 2 W, Pi 5 | ✅ | Los tres validados; Pi 5 sin geometría añadida y variante reducida aparte (`variante-reducida.glb`, 0,73× triángulos) |
| R.6 ESP32-S3 y NUCLEO | ✅ | `scripts/exportar-dibujo.sh` (GLTFExporter en el visor del clon) → rediseño → validados; nota `entregas/fase2-cambios.md` |
| R.7 Iluminación del visor | ✅ | `entregas/visor-iluminacion.patch` (RoomEnvironment + PMREM, tone mapping neutro, 0,5 / 1,0 / 0,9); tsc y eslint OK |
| R.8 Galería e informe | ✅ | `entregas/revision.html` (sin red; antes/después 4 ángulos × 2 temas, grilla 2×2, métricas, FPS, validación, decisiones exportables a .md), `INFORME.md`; visor en 5293 corriendo |

## Decisiones

- Decidí desempacar los GLB con `gltf-transform` 4.5.1 y `meshoptimizer` 1.3.0 (npm, versiones fijas) porque el importador de Blender 4.5 no lee `EXT_meshopt_compression`; para cambiarlo, otro decodificador en `tools-node/desempacar.mjs`.
- Decidí guardar el nombre y los `extras` de cada nodo como texto en `extras.fm` antes de Blender y restaurarlos después (`scripts/restaurar.py`), porque Blender recorta los nombres a 63 bytes, renombra los repetidos y no conserva bien las listas de texto; para cambiarlo, quitar `--stash` y el paso `nombres`.
- Decidí agregar al clon un gancho de captura solo de desarrollo (`scripts/clon-captura.patch`, sin commit) para fijar la cámara; los mismos ángulos (`estilo/angulos.json`) sirven para el antes y el después; para cambiarlo, otros valores en ese archivo.
- Decidí no versionar el clon (`vendor/`, en `.gitignore`): pesa 172 MB y se rehace con el README.
- Los FPS se miden con SwiftShader en un contenedor limitado a 2 CPU, con el visor de `main` (sin el arreglo de oclusión de la Etapa 18): sirven para comparar antes y después, no como valor absoluto.
- Decidí dejar los metales en metálico 0,5–0,6 y no en 1, porque el visor actual no tiene mapa de ambiente y un metal puro se ve negro en three.js; para cambiarlo, `metalico` en `estilo/materiales.json` (con la luz de la R.7 aguantan más).
- Decidí unir los vértices coincidentes del PCB antes del bisel, porque el importador separa las caras de una caja y el bisel no encontraba aristas; las posiciones no cambian.
- Decidí permitir texturas de 2048 px solo donde la configuración de la placa las declara con su motivo: el horneado de la IM-V2 y la Pi 5, y la serigrafía dibujada de ESP32 y NUCLEO (la escena la pinta a 2048 de ancho; a 1024 no se leen los pines).
- Decidí que la escena dibujada se exporte con el tema claro, porque sus colores salen de los tokens CSS; para cambiarlo, `colorScheme` en `scripts/exportar-dibujo.mjs`.
- Decidí leer el modelo de origen del commit del clon y no de su árbol de trabajo, porque una corrida de la IM-V2 tomó el modelo rediseñado que había puesto para capturar y lo rediseñó otra vez (86.000 triángulos en gris neutro); para cambiarlo, `scripts/placa.sh`.
- Decidí el tone mapping neutro (Khronos PBR Neutral) y no AgX ni ACES, porque esos desaturan o corren los tonos y los colores de marca dejan de coincidir; para cambiarlo, `studioLight()` en `entregas/visor-iluminacion.patch`.
- Decidí que cada material nuevo herede la doble cara (`doubleSided`) del material original, porque Blender crea los materiales con doble cara y eso duplicaba las caras que rasteriza SwiftShader (Uno 16 → 10 FPS; sin doble cara, 15). Lo probé descartando antes el barniz, la oclusión horneada y la cuantización, que no cambiaban el FPS; para cambiarlo, `use_backface_culling` en `scripts/redisenar.py`.
- Decidí medir el FPS de las tres condiciones en una misma sesión y reiniciar el visor del clon entre cambios de `board.json`, porque Vite siguió sirviendo la escena dibujada del ESP32 y el NUCLEO después de volver a los originales (dos capturas de la luz salieron con el modelo viejo; se rehicieron).
- Decidí aplicar al clon (sin commit) el arreglo de velocidad de la IM-V2 de etapa-18 (`scripts/clon-oclusion.patch`), porque `main` no lo tiene y el visor de revisión se trababa al girarla (3,77 s de JS por cada 2 s de arrastre; con el arreglo, 0,01 s); para quitarlo, `git -C vendor/firmlab apply -R ../../scripts/clon-oclusion.patch`.
