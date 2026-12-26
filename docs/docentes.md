# Guía para docentes: cómo agregar contenido

Todo el curso es texto en el repo: los handbooks en LaTeX, las lecciones en TypeScript, las placas en JSON y el código de los labs en C/C++. Agregar algo es editar archivos, probar en local y desplegar. Esta guía dice **dónde** va cada cosa y **cómo** se comprueba. Para más detalle técnico, ver [teoria.md](teoria.md), [agregar-una-placa.md](agregar-una-placa.md), [agregar-una-pieza.md](agregar-una-pieza.md) (un sensor o actuador propio, también desde la plataforma, en `#/parts/new`), [emulacion.md](emulacion.md) y `apps/web/docs/I18N.md`.

> **¿Enseñas en un colegio?** La sección **Colegio** (14 a 18 años) trae su propia guía para
> docentes dentro de la plataforma (`#/colegio/docentes`) y en [colegio.md](colegio.md): cómo
> instalarla sin Internet, cómo fijar la sección para todo el curso (`FIRMLAB_SECCION=colegio` en el
> servidor o `firmlab start --seccion colegio` en cada equipo, ver [servidor.md](servidor.md)), la
> planificación de cada proyecto y el modo docente. Esta página es otra cosa: cómo agregar contenido.

## Colegio: el material para docentes (Etapa 24.4)

| En la plataforma | Qué tiene | Dónde se edita |
|---|---|---|
| `#/colegio/docentes` | Uso en clase (Lite sin Internet, sección fija, mover el avance), ruta del docente de 2 h 30, lista de compras por grupo, espacio para el currículo, modo docente | `apps/web/src/locales/{es,en}/docentes.json`; la lista de compras sale de los materiales de cada proyecto (`content/colegio/projects.ts`) |
| `#/colegio/docentes/COL-xx` | Objetivos, clase de 45 y de 90 minutos, qué se necesita, cómo empezar, preguntas, rúbrica (3 criterios × 3 niveles), errores frecuentes y la solución del desafío | `docentes.json` → `projects.COL-xx`; la solución en `packs/firmware/arduino-uno-r3/labs/COL-xx/solucion/main.cpp` |

- **Currículo:** el espacio queda vacío a propósito. FirmLab no inventa objetivos ni códigos
  oficiales; los completa el equipo del curso en `docentes.json` → `curriculum`.
- **Modo docente:** en Lite (o con `FIRMLAB_DOCENTES=open`) es un interruptor en ese navegador, con
  la advertencia «las soluciones quedan visibles en este equipo». En el servidor con login
  (`FIRMLAB_DOCENTES=docentes`, grupos separados por coma) solo lo tienen esos grupos
  (`GET /api/colegio`). **Esconde las soluciones, no las protege:** están en el repositorio público
  y en los archivos de la guía.
- **El banco en clase (Etapa 28.1.2):** con el modo docente, «Para docentes» muestra una tabla con
  cómo empieza el banco en cada proyecto: **armado** (el alumno mira, toca las piezas y programa),
  **con piezas** (faltan los cables) o **vacío** (arma todo). Lo recomendado: proyectos 1 y 2
  armados, 3 y 4 con piezas, del 5 en adelante vacío; el valor de fábrica está en
  `content/colegio/projects.ts` → `armado`. Ahí mismo se puede **ocultar «Ármalo por mí»** en ese
  navegador; para todo el curso, `FIRMLAB_ARMALO=no` en el servidor ([servidor.md](servidor.md)).
  Ahí también se permite el **kit LiPo para motores** (apagado de fábrica; `FIRMLAB_LIPO` manda si el
  servidor lo fija). «Probar» espera hasta marcar protección, fusible, interruptor, conector
  polarizado y un adulto presente. El interruptor de este navegador no cambia a PhD Radrigan: solo el servidor.
  «Siguiente paso» queda siempre: pone solo la próxima pieza o el próximo cable, con su explicación.
- La prueba `features/colegio/teachers.test.tsx` revisa que cada proyecto tenga su planificación
  completa en los dos idiomas y que el currículo no traiga códigos inventados.

## Antes de empezar

```
make bootstrap      # una vez
make web            # la guía en http://localhost:5180, con el API y el runner
make check          # typecheck, lint y tests: debe pasar antes de cada commit
```

La interfaz abre en **inglés**; cada lector elige español (u otro idioma) en el menú de idioma y la elección queda guardada en su navegador. Los textos se escriben **en inglés** en la fuente; el español va como traducción encima (si falta una frase, se ve en inglés, nunca rota). Los textos de la interfaz van en `apps/web/src/locales/{en,es}/*.json`, nunca escritos dentro de un componente.

## Qué quiero hacer → dónde

| Quiero… | Edito | Compruebo |
|---|---|---|
| Corregir o ampliar la teoría | `packs/courses/<curso>/source/*.tex` | `make theory`, `make check` |
| Agregar un capítulo o un curso | El `.tex` y, si es un curso nuevo, `packages/content-tools/src/courses.ts` y `COURSES` del Makefile | `make theory` (falla si algo no llegó) |
| Unir teoría y práctica | `packs/courses/map.json` | `make check` (los tests exigen que cada id exista) |
| Agregar una lección | `apps/web/src/content/lessons/<pista>.ts` | `make check`, la lección en el navegador |
| Traducir una lección | `apps/web/src/locales/es/content/lessons/<pista>.json` | `make check` |
| Que un lab se compile y emule | El código del lab y el catálogo del runner | El modo «Emulado» de la lección |
| Agregar una placa (sin labs propios) | Un kit de placa en `#/boards/new` (o su ZIP) | [board-kit.md](board-kit.md): la revisión dice el nivel (Catálogo, Simulada, Emulada) |
| Agregar una placa con labs propios | `packs/boards/<id>/board.json` | [agregar-una-placa.md](agregar-una-placa.md) |
| Actualizar el PDF de la vista Libro | El `.tex` (las figuras excluidas en `packs/courses/excluded-media.txt`) | `make theory-pdf` (falla si se lee una figura excluida) |
| Ubicar un tutorial de KiCad en la biblioteca (tema, previos, proyecto, video) | `apps/web/src/content/pcb-tutorials.ts` | `make check`, `#/pcb` |
| Agregar un video a un tutorial | Sus estados en `packs/courses/pcb-v12/kicad/tutorials/states.py`, su `video.json` y su id en `TUTORIAL_VIDEOS` del Makefile | `make kicad-ref`, `make tutorial-videos TUTORIAL=<id>`, el stepper ([kicad.md](kicad.md)) |
| Agregar una página de ayuda de la plataforma | `docs/help/en/<id>.md` y `docs/help/es/<id>.md` | `make check` (enlaces y los dos idiomas), `#/help` |
| Que el asistente sepa lo nuevo | Nada: se reindexa | `make assistant-index`, y `make assistant-eval` para comprobar que no empeoró |

## Una placa desde la web

La tarjeta **Add a board** de la galería (`#/boards/new`) abre un asistente de siete pasos: datos básicos, pines (`pins.csv`), hardware de la placa, imágenes, documentos, firmware y emulación, y revisión. Cada paso se revisa mientras se escribe; la revisión dice a qué nivel llega la placa y qué le falta para el siguiente. Desde ahí se **guarda** en el sitio (si el servidor lo permite: `BOARDS_EDITORS`, ver [despliegue.md](despliegue.md)) o se **descarga el kit** en ZIP para entregarlo o subirlo a git. El ejemplo completo está en `packs/boards/_template/`; el formato, en [board-kit.md](board-kit.md).

Una placa agregada así aparece en la galería con la insignia **Custom**, con su pinout, imagen, modelo 3D y documentos, pero sin lecciones propias: escribir labs para ella es trabajo de desarrollo. Quien puede editar la quita con «Remove this board» en su página.

## Un capítulo de teoría

1. Escribe o corrige el `.tex` del handbook en `packs/courses/<curso>/source/`. Los dibujos TikZ se convierten solos a SVG.
2. `make theory`. Regenera `packs/courses/<curso>/theory/` (un JSON por sección) y termina con error si alguna sección, figura o referencia no llegó.
3. Si el capítulo tiene práctica, agrégalo a `packs/courses/map.json`: la unidad con sus lecciones, placas y piezas. La web muestra «Llévalo a la práctica» y, en la lección, «La teoría de este lab».
4. `make check` y revisa el capítulo en `#/theory`.
5. Commitea juntos el `.tex` y `theory/`.

Los ids de las unidades salen del título de la sección: si cambias un título, los tests marcan las referencias que quedaron apuntando al id viejo en `map.json`.

## Una lección

Una lección es un objeto `LessonEntry` (`apps/web/src/domain/lesson.ts`) en el archivo de su pista. El ejemplo más simple está en `apps/web/src/content/lessons/stm32.ts`:

| Campo | Qué es |
|---|---|
| `id`, `track`, `title`, `heading` | Identificador (`ST-27`), pista, título corto y título de la página |
| `goal`, `goalLine`, `learn` | Qué logra el alumno, la fórmula o idea central, y lo que aprende |
| `status` | Honesto: «simulated, not yet run on a board» hasta probarla en una placa real |
| `pins` | Los pines que usa, con su nombre en el pack de la placa: así se marcan en el pinout |
| `wiring`, `steps`, `note`, `panels` | Cableado, pasos (el alumno los marca), notas y paneles |
| `cmd` | Cómo se compila y graba. En esp-labs, `pio run -d labs/<lab> …`; eso también une la lección con su código |
| `preview` | El widget de simulación del lab, si tiene (ver `apps/web/docs/ARCHITECTURE.md`) |

Después:

1. `cd apps/web && pnpm i18n:extract` agrega las frases nuevas al catálogo de traducción.
2. Traduce en `apps/web/src/locales/es/content/lessons/<pista>.json`.
3. `make check` y abre `#/lessons/<id>` en la guía, en escritorio y en el teléfono (390 px).

Una pista nueva pide además su entrada en `content/tracks.ts`, su icono y su kit: ver §3 de [agregar-una-placa.md](agregar-una-placa.md).

## El kit de un lab (preguntas, datos, falla, informe, rúbrica)

33 labs (MOD, POT, SEN-01 a 06 y SYS-01 a 13) terminan con un kit. Es un archivo por lab, en los dos idiomas:

| Archivo | Qué tiene |
|---|---|
| `packs/lab-kits/<ID>.json` | Tres preguntas, qué son los datos, la falla (archivo, texto que se busca y texto que se pone), pistas, causa y arreglo, dos criterios de la rúbrica y notas para docentes |
| `packs/lab-kits/data/<ID>.csv` | Los datos para analizar. Salen de los modelos de `packages/sim-core/src/kits/data.ts` |
| `packs/lab-kits/evidence/<ID>.txt` | Lo que hace el programa con la falla. Las líneas que empiezan con `#` son notas, `# español \| English` |

- La página aparece sola cuando el archivo existe. `make lab-kits-check` repite todos los datos y las fallas del Uno
  (unos 6 minutos); las del ESP32-S3 se graban en QEMU con `tools/lab-kits/record.sh`.
- Si cambias un programa que tiene falla, la prueba `content/lab-kits.test.ts` avisa cuando el cambio ya no calza.
- `"review": "pending"` muestra «pendiente de revisión docente». Pásalo a `"done"` cuando una persona lo haya revisado.
- Las respuestas se ven con el modo docente, que las esconde pero no las protege.

## Que un lab se compile y emule

- **ESP32‑S3 (esp-labs):** el lab vive en `upstream/esp-labs/labs/<lab>/` con su `platformio.ini` y `src/`. El runner lo ofrece si en `upstream/esp-labs/labs.json` está marcado `"buildable": true` y tiene `envs`. Pruébalo con `make fw LAB=<lab>`.
- **STM32 (labs ST del handbook):** el `main.c` va en `packs/courses/firmware-v9/source/lab_projects/09_expanded/ST-xx/` y define una función de entrada (por ejemplo `pwm_demo`). Agrégalo a `ST_LABS` en `apps/runner/firmlab_runner/labs.py`, con esa función y un título. Pruébalo con `make stm32 LAB=ST-xx`. Si el lab usa un periférico que el proyecto CubeMX (`packs/firmware/nucleo-g474re/src/main.c`) no inicializa para todos, se agrega ahí bajo `#ifdef LAB_ENTRY_<función>`, como el ADC de `adc_demo`. Las globales `lab_…` que el lab deja como resultado se ven en el monitor si están en `WATCH` (`packs/emulators/renode-stm32g474/bridge.py`).
- **Arduino Uno:** cada lab es una carpeta `packs/firmware/arduino-uno-r3/labs/UNO-xx/` con su `src/main.cpp` y un `README.md` (la primera línea `# ` es el título). El runner los encuentra solos; se emulan en el navegador (avr8js). Pruébalo con `make uno LAB=UNO-xx`, y si cambia el código de UNO-01…05, regenera los `.hex` de los tests con `make uno-fixtures`.
- **En la lección:** el widget del lab muestra el selector «Simulado / Emulado» con `RunModeSwitch` y `LazyEmulatorPanel` (ejemplo: `apps/web/src/labs/stm32/UartPreview.tsx`).
- **Qué ve el alumno:** depende del emulador. La tabla de [emulacion.md](emulacion.md) dice qué periféricos están modelados; en el pack de la placa, `simulation` declara cada uno como `ok`, `partial` o `missing`, y solo se marca `ok` lo que se probó.

## Publicar los cambios en el servidor

```
git pull
make check
make deploy-build && make deploy-up
make assistant-index     # si cambió la teoría o el código de los labs (unos 30 min en CPU)
```

`make deploy-up` termina probando la guía a través del proxy. La guía funciona sin conexión (la guarda un service worker), así que los alumnos ven un aviso: «Hay una nueva versión de la guía lista. Recargar». El `index.html` y el service worker nunca se guardan en caché del navegador, así que el aviso llega en la siguiente visita.

## PhD Radrigan, el tutor

El asistente se presenta como **PhD Radrigan** y es un tutor: explica con citas y enlaces. Desde la Etapa 11 puede mostrar **un ejemplo corto** (unas 20 líneas, 30 como máximo) que ilustre un concepto, con nombres genéricos y el enlace a la lección; **no resuelve labs ni tareas**, no completa ni corrige el código de un lab entero, y una respuesta que se parezca al código de un lab se cambia por pistas. Eso lo revisa el servidor, no solo las instrucciones del modelo (ver [asistente.md](asistente.md)). Si un alumno necesita ver el código del lab, el lector de la lección (`#/lessons/<id>/code`) es el lugar; el tutor lo enlaza. Las preguntas sobre cómo usar la plataforma las responde con las páginas de `docs/help/`.

## Lo que no se puede agregar

El repo es MIT. El material de terceros que no se puede redistribuir no entra, ni al repo ni al índice del asistente: hojas de datos con copyright, imágenes de otros, modelos 3D comerciales. Esos se **enlazan** (las hojas de datos en `datasheets` del pack de la placa). Ante la duda, revisa `THIRD_PARTY_NOTICES.md`.
