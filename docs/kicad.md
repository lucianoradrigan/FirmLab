# KiCad en la plataforma: `#/pcb` y `apps/api`

La parte práctica del curso de PCB tiene dos mitades:

- **La web** (`#/pcb…`). Muestra los tutoriales, las calculadoras y el proyecto de referencia. Funciona sin servidor y sin Internet.
- **El API** (`apps/api`). Corre KiCad 10 de verdad: revisa proyectos (ERC/DRC) y hace la búsqueda guiada de piezas.

KiCad nunca se enlaza con el código MIT. Es un proceso aparte (`kicad-cli` y `pcbnew`) dentro de la imagen `firmlab/kicad-worker`.

```
make web        # guía (5180) + API (127.0.0.1:8000); Vite reenvía /api al API
make api        # solo el API
make api-test   # tests del API contra KiCad real (pytest, 12 casos)
make kicad-ref  # regenera los proyectos de referencia, sus vistas y los estados de los tutoriales
make tutorial-videos [TUTORIAL=id]   # videos de los tutoriales (ver «Videos de los tutoriales»)
```

## Lo que ve el alumno

| Ruta | Qué hace | ¿Necesita el API? |
|---|---|---|
| `#/pcb` | Las herramientas y la **biblioteca de tutoriales**: los 16 tutoriales guiados del handbook (12 mini‑tutoriales, 3 laboratorios y el desafío integrador) en tarjetas agrupadas por tema (Fundamentos, Bibliotecas y footprints, Potencia, Integridad de señal y RF, Verificación y fabricación, Proyectos), con búsqueda, filtros de tema, nivel y avance, tiempo estimado, qué hacer antes y el avance del alumno | No |
| `#/pcb/tutorials/:sección?step=n` | El tutorial como **stepper**: primero el objetivo y los prerrequisitos (con el video, si lo hay, y los enlaces al capítulo, al proyecto de referencia y a las calculadoras), luego un paso por pantalla, la explicación y «Check your design». Barra de progreso, anterior/siguiente, «Marcar como hecho» y «Más detalle» para los pasos largos. Lo marcado se guarda en el navegador (`firmlab-pcb-ticks`, las mismas claves de antes) | No |
| `#/pcb/calculators` | Ancho de pista, ventana de pull‑up de I²C, reflexión, polarización de RS‑485, asentamiento del ADC con su filtro, cargador MCP73831 y pérdida del LDO. Son las fórmulas del handbook, portadas desde su Python y probadas con los mismos casos (`domain/pcb/calc.test.ts`) | No |
| `#/pcb/reference` | El proyecto de referencia: esquemático, cobre de cada cara, la placa en 3D (GLB en Stage3d), el ZIP del proyecto y los informes ERC/DRC que escribió KiCad | No |
| `#/pcb/check` | Sube un proyecto en ZIP y recibe el ERC y el DRC (con paridad del esquemático), cada violación explicada y enlazada a su sección del handbook | Sí |
| `#/pcb/parts?q=…` | «De la pieza a KiCad», en seis pasos: buscar, datasheet, símbolo y footprint, auditoría, librería del proyecto y modelo 3D | Sí |

Sin el API, las páginas que lo necesitan lo dicen y muestran cómo levantarlo (`make api`). El resto sigue funcionando.

## Proyecto de referencia (`packs/courses/pcb-v12/kicad/`)

`generate.py` escribe dos proyectos con las librerías oficiales de KiCad 10. `build.sh` exporta sus vistas a `<proyecto>/views/`. Los dos corren en la imagen del API.

- **`devkitc-shield/`**: un shield de 2 capas para la ESP32‑S3‑DevKitC‑1.
  - Dos tiras de 22 pines a 25,40 mm entre filas. Es la medida del plano de Espressif; el footprint oficial de KiCad usa 22,86 mm, una discrepancia conocida.
  - LED con 470 Ω en GPIO5, y pulsador con pull‑up de 10 k en GPIO4.
  - Conector Qwiic (JST SH 4 pines) con pull‑ups de 2k2 en GPIO8/GPIO9, y 100 nF de desacople.
  - Bus de 3V3 en la cara inferior y planos de GND en las dos caras.
  - **ERC 0 / DRC 0**, con todas las severidades y con paridad del esquemático.
- **`devkitc-shield-drc-error/`**: la misma placa con **un** defecto conocido. Un tramo de SCL pasa a 0,1 mm de SDA, contra una separación mínima de 0,2 mm, y el DRC da exactamente 1 error `clearance`.

Las vistas son las que dibuja KiCad: `schematic.svg`, `top.svg`, `bottom.svg` (espejada), `board.glb`, `erc.json`, `drc.json` y `<proyecto>.zip`. Se commitean, así que la web compila sin KiCad. Los UUID son estables (uuid5), también los de los footprints, pistas y zonas de la placa (`stable_uuids`, desde la Etapa 10.7b; antes KiCad los sorteaba y guardaba los footprints en otro orden cada vez). Por eso regenerar sin cambios produce los mismos `.kicad_sch` y `.kicad_pcb`. Las vistas no son idénticas byte a byte: los SVG y los JSON llevan la fecha de exportación, y el teselado del GLB varía. Conviene commitearlas solo cuando cambió el proyecto.

## Biblioteca de tutoriales

- El texto, el nivel («INTERMEDIATE», la primera línea de cada tutorial) y los pasos salen del handbook (`domain/pcb/tutorials.ts`, `domain/pcb/tutorial-library.ts`).
- El tema, los tutoriales previos, los proyectos de KiCad que usa y su video están en `apps/web/src/content/pcb-tutorials.ts`. Un tutorial nuevo del handbook aparece solo en la biblioteca (en «Proyectos» hasta que se le asigne un tema).
- El tiempo es una estimación: 4 min por paso de KiCad y 10 de lectura (×1,5 en los avanzados).

## Tutoriales visuales

Cada carpeta de `packs/courses/pcb-v12/kicad/tutorials/<id>/` con un `steps.json` es un tutorial cuyos pasos se ven:

- `states.py` dibuja el proyecto de cada paso con `kit.py` (símbolos y huellas de KiCad, hojas, pistas, vías, zonas); `node.py` es la placa Telemetry_Node que comparten varios.
- `build.py states <id>` los construye y corre ERC y DRC: si un estado no da **exactamente** lo declarado en `steps.json` (errores, y aparte las conexiones por trazar), falla.
- `shots.py` maneja la ventana real de KiCad dentro de un contenedor sin red (`gui/README.md`); `build.py views <id>` recorta, comprime y empaqueta el ZIP de cada paso en `views/`, que sí va en git.
- `make tutorial-steps TUTORIAL=<id>` hace todo lo anterior.

**Un cable que se bifurca lleva una etiqueta, no un punto.** Al abrir una hoja, la ventana de KiCad 10.0.8 pierde los puntos de unión de tres cables y su ERC da errores que `kicad-cli` no da. `kit.py` se niega a dibujar una unión de tres.

## Videos de los tutoriales

Grabar la interfaz de KiCad es frágil, así que los videos se **arman con la salida real de KiCad**, sin narración:

```
packs/courses/pcb-v12/kicad/tutorials/
  states.py            make kicad-ref: escribe los estados de cada paso con generate.py
  <id>/steps/NN-…/     un proyecto KiCad por paso clave (.kicad_sch / .kicad_pcb), commiteado
  <id>/video.json      las escenas: estado, vista, segundos y el texto en inglés y español
  render.py            make tutorial-videos, en firmlab/kicad-worker
  publish.py           copia a .cache/tutorial-videos/public y escribe manifest.json
```

1. **Vistas.** `kicad-cli` exporta cada estado: el esquemático y las capas de la placa en PDF (Ghostscript los rasteriza), y los informes ERC, DRC (con zonas rellenadas), Gerber y taladros, que se muestran como tarjetas. El 3D es `kicad-cli pcb render`, guardado con el estado (`render-3d.png`) porque el trazador de rayos varía unos píxeles de una corrida a otra.
2. **Cuadros.** Cada escena es un cuadro de 1280×720 con el número del tutorial y el paso. Lo que cambió desde la escena anterior de la misma vista va **resaltado**, con la diferencia de los dos renders. Si el cambio es diminuto, se agrega una ampliación. En una placa con errores de DRC, la marca va donde KiCad dice que está el error, calibrada con el contorno `Edge.Cuts`.
3. **Video.** ffmpeg (`jrottenberg/ffmpeg:6.1-ubuntu`) une los cuadros con fundidos y produce MP4 (H.264) y WebM (VP9), más subtítulos WebVTT en inglés y español con los tiempos de las escenas. No hay narración en esta etapa.
4. **Determinista.** Las mismas entradas dan los mismos bytes: un hilo, banderas bitexact, sin fechas, y las violaciones ordenadas (los verificadores de KiCad corren en paralelo).
5. **Web.** `apps/web/tools/tutorials/vite-plugin.ts` sirve `.cache/tutorial-videos/public` en `tutorial-videos/` (con rangos, para poder saltar) y lo copia a `dist/`. Sin videos, el stepper no muestra ninguno. El `<video>` no se reproduce solo, trae los dos subtítulos y abre con el del idioma del lector.

**Los tutoriales visuales no necesitan `video.json`.** `film.py` arma su video (60 a 90 s, menos de 1 MB por archivo) con las mismas imágenes, marcas e instrucciones de sus pasos: cada paso muestra el antes, el después y su instrucción como subtítulo, así que el video no puede decir algo distinto de la página. Los que tienen `steps.json` usan `film.py`; los que solo tienen `video.json`, `render.py`.

Para agregar uno sin pasos visuales: escribe sus estados en `states.py`, su `video.json` (las vistas son `sch`, `copper`, `top`, `bottom`, `3d`, `erc`, `drc` y `files`) y su id en `video` de `pcb-tutorials.ts`.

**Grabar la interfaz real (spike, Etapa 10.7b).** Se probó KiCad 10 en Xvfb, manejado con `xdotool` y grabado con `ffmpeg x11grab`:
- KiCad abre en 3 s y la grabación funciona.
- El asistente de primer arranque y un diálogo de confirmación imprevisto bloquean la carga de la placa.
- Los clics van por coordenadas y dependen de los tiempos. En la segunda iteración, el menú Inspeccionar → DRC no se abrió.

Hacerlo fiable exigiría preconfigurar KiCad y automatizar sus diálogos uno por uno. **No se adoptó**: los videos se arman con la salida de `kicad-cli`.

## El API (`apps/api`, FastAPI)

| Endpoint | Qué devuelve |
|---|---|
| `GET /api/health` | `{ok, kicad}` |
| `POST /api/kicad/check` | Recibe un ZIP en `multipart` y devuelve `{project, files, kicad, erc, drc, ms}`. Los motivos de rechazo son `not_zip`, `too_large`, `too_many_files`, `unsafe_path`, `no_project`, `several_projects`, `timeout` y `kicad_failed` |
| `GET /api/parts/search?q=` | Componentes del curso, símbolos y footprints de KiCad ordenados por relevancia, más un enlace a SnapEDA (solo el enlace) |
| `GET /api/parts/symbol/{lib}/{name}` (+ `/svg`) | Los pines, el datasheet y los footprints sugeridos de un símbolo, y su dibujo |
| `GET /api/parts/footprint/{lib}/{name}` (+ `/svg`, `/glb`) | Los pads, el paso, el pad 1, el courtyard, el cuerpo en F.Fab y los modelos 3D, con el dibujo y el GLB |
| `GET /api/parts/component/{id}` (+ `/symbol/svg`) | Una pieza de `packs/components/` y su símbolo generado |
| `POST /api/parts/project-library` | Un ZIP con `sym-lib-table`, `fp-lib-table` y `libs/` (el símbolo, el footprint y el STEP, enlazados con `${KIPRJMOD}`), listo para copiar en el proyecto |

**El ZIP subido no es de confianza.** Así se trata:

- Se rechaza si pesa más de 20 MB comprimido o más de 120 MB descomprimido, o si tiene más de 600 entradas.
- También se rechazan las rutas absolutas, `..`, `~` y los enlaces simbólicos.
- Solo se descomprimen las extensiones de KiCad y los documentos.
- Se revisa en una carpeta temporal que se borra al terminar.
- KiCad corre con un límite de tiempo, y de a un proyecto por vez.

Nada queda guardado. El índice de las librerías y las SVG/GLB generadas se guardan en `.cache/api/`.

## Piezas del curso (`packs/components/<id>/component.json`)

Sirven para cuando KiCad no trae la pieza. Por ejemplo, **el BMI270 no tiene símbolo en KiCad 10**, aunque su footprint `Package_LGA:Bosch_LGA-14_3x2.5mm_P0.5mm` sí está.

El pack guarda tres cosas:

- Los hechos del datasheet: tabla de pines, encapsulado, paso, cuerpo y qué buscar en el datasheet.
- El footprint oficial que corresponde.
- Un símbolo oficial con el que comparar.

Con eso el asistente genera el símbolo, compara pin por pin contra `Sensor_Motion:BMI160` (14 de 14 coinciden) y audita el footprint contra el datasheet.

El esquema está en `packages/pack-schema/src/component.ts` (`schema/component.schema.json`). Agregar una pieza es agregar una carpeta: los tests validan que tenga una fila por pin del encapsulado.

## Cuidado al desarrollar

**Caché de Vitest.** Vitest 5 guarda las transformaciones de módulos en `node_modules/.vitest-cache`, y su clave es el contenido del archivo. Si agregas un JSON que entra en un `import.meta.glob` (por ejemplo un catálogo nuevo en `locales/`) sin tocar el archivo que tiene el glob, los tests siguen viendo la lista vieja. En ese caso borra esa carpeta.

**Visor del proyecto.** Hoy las vistas son las SVG que exporta `kicad-cli`. [KiCanvas](https://github.com/theacodes/kicanvas) (MIT) permitiría navegar el proyecto con capas y zoom, pero no está publicado en npm, así que habría que compilarlo desde un commit fijado. Eso queda pendiente de aprobación.
