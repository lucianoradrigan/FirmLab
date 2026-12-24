# El servidor del curso: tamaños, capacidad y notebooks (Etapa 12)

Cómo dimensionar el servidor y cómo usarlo desde las guías instaladas en los notebooks de los
alumnos. Para levantarlo (TLS, login, respaldos) ver [despliegue.md](despliegue.md).

## Elegir un tamaño

En `.env.deploy`, `DEPLOY_PRESET` elige uno de los tamaños de `infra/presets`.
`make deploy-up` lo aplica encima de `infra/compose.yaml`, y el preset manda sobre los cupos que
estén escritos en `.env.deploy`.

| Preset | Máquina | Qué ofrece |
|---|---|---|
| `small` | 4 vCPU, 8 GB, sin GPU | Compilar, emular y la revisión de KiCad. Sin asistente |
| `medium` | 8 vCPU, 16 GB, sin GPU | Todo; PhD Radrigan en CPU responde una pregunta a la vez y el resto espera en la fila |
| `large` | 16 vCPU, 32 GB, GPU NVIDIA de 16 GB | Todo; PhD Radrigan responde varias preguntas a la vez en la GPU (`ASSISTANT_SLOTS=4`, `OLLAMA_NUM_PARALLEL=4`) |
| `none` | — | Los cupos de `.env.deploy`, tal como estén |

`make deploy-doctor` revisa si el equipo alcanza para el preset (CPU, memoria, 40 GB libres, Docker
y, en `large`, que Docker llegue a la GPU) y luego la configuración (`make deploy-config`). No
cambia nada.

## Capacidad medida

Medida el 2026-12-07 con `tools/loadtest` en el equipo de referencia: 12 núcleos y Docker 29.1.3. Cada preset se simula con sus límites de CPU y memoria por contenedor, que se suman en el mismo equipo. Un alumno simulado compila cada uno o dos minutos, o mira el emulador 30 s y vuelve a los 20 a 40 s. Los alumnos empiezan dentro de los primeros 20 s, no todos en el mismo instante.

| Preset | Compilar (alumnos a la vez) | Emular (sesiones a la vez) | PhD Radrigan |
|---|---|---|---|
| `small` | **24** (p95 10 s); con 32, 14 % recibe «cola llena» | **2** (listo en 2,4 s); con 4, la mitad recibe «ocupado» | apagado |
| `medium` | **32** (p95 2,8 s); con 48, 6 % recibe «cola llena» | **4** (listo en 2,5 s); con 8, 31 % recibe «ocupado» | **2** preguntando a la vez (primera palabra p95 57 s); con 4, p95 133 s. Muestra chica, de 1 a 4 respuestas por nivel |
| `large` | no medido: este equipo tiene 12 núcleos y no tiene la GPU disponible en Docker | | |

Cómo leerla:
- **Compilar escala bien:** PlatformIO guarda en caché el framework y solo recompila el código del alumno (1 a 3 s). La primera compilación de cada lab tarda minutos: compila cada lab una vez antes de la clase.
- **Emular** es lo que más limita. Cada sesión es un emulador entero corriendo, así que la capacidad es la cantidad de cupos (`RUNNER_EMULATOR_SLOTS`), con 1 CPU por cupo. Para un curso de 30 en que todos emulan a la vez hacen falta unos 30 cupos y 30 CPU. Lo práctico es Lite en los notebooks: Arduino se emula en el navegador, y el resto por turnos.
- **PhD Radrigan en CPU** (4 CPU, `qwen3.5:9b`) atiende a unos dos alumnos preguntando a la vez. Los demás esperan en la fila viendo su lugar. Con una GPU (`large`) se espera mucho más, pero no está medido: este equipo todavía no tiene la GPU en Docker.
- **Los números son de un solo equipo**, con cuotas de CPU. En una VM real el disco y la red pueden cambiarlos. Mídelo en tu servidor con `tools/loadtest/run.sh`.

## Cuando hay más alumnos que cupos

Nada se cae en silencio:

- **Compilar:** las compilaciones esperan en una cola (`RUNNER_BUILD_QUEUE`). Si la cola está
  llena, el alumno ve «Hay muchas compilaciones en cola» y puede reintentar.
- **Emular:** con todos los cupos ocupados (`RUNNER_EMULATOR_SLOTS`) el emulador responde «busy» y
  la guía lo dice. Cada sesión dura como máximo `RUNNER_EMULATOR_MAX_SECONDS` (15 min).
- **PhD Radrigan:** responde `ASSISTANT_SLOTS` preguntas a la vez. Otras `ASSISTANT_QUEUE` esperan
  por orden de llegada, y cada alumno ve su lugar («eres el número 2 en la fila»). Más allá de eso,
  la respuesta inmediata es «está ocupado». Quien cierra el panel mientras espera libera su lugar.

## Guías instaladas en los notebooks (`LAPTOP_CLIENTS`)

Un alumno con el perfil Lite o Standard puede usar el servidor para lo pesado: en **Ajustes →
Servidor del curso** escribe su dirección (`https://…`). La guía sigue en su notebook
(`http://127.0.0.1:<puerto>`), y la compilación, la emulación, KiCad y PhD Radrigan van al servidor.

Para aceptarlo, en `.env.deploy`:

```
LAPTOP_CLIENTS=on
AUTH=none
```

Caddy responde entonces a CORS solo para orígenes de loopback (`http://127.0.0.1:*`,
`http://localhost:*`), en las rutas del runner, KiCad, piezas y el asistente. No hay cookies de por
medio.

**Por qué requiere `AUTH=none`:** el login institucional usa una cookie de sesión del servidor.
Desde la guía del notebook esa cookie es de terceros: Safari y Firefox la bloquean, y Chrome
también en incógnito o con esa opción activada. Con login, las guías de los notebooks no podrían
usar el servidor, y
`make deploy-config` marca la combinación como error. Si el curso necesita login, los alumnos usan
la guía del servidor, no la del notebook. Para limitar quién llega, sirve una red de la
universidad o una VPN (`BIND_ADDRESS`).

El servidor nunca se configura por un enlace (`?server=…`): solo desde Ajustes o desde el
lanzador (`firmlab start --server https://…`), para que un enlace no pueda mandar el código
del alumno a otro sitio. El WebSocket del emulador rechaza páginas de otros sitios. Para agregar
otro origen: `RUNNER_ALLOWED_ORIGINS=https://otra-guia.ejemplo.edu`.

## Fijar la sección: Universidad o Colegio (Etapa 24)

FirmLab tiene dos secciones: **Universidad** (el curso completo) y **Colegio** (14 a 18 años, solo
el Arduino Uno y el lenguaje Arduino; ver [colegio.md](colegio.md)). Por defecto cada alumno elige
con las pestañas de arriba, y la primera vez la portada le muestra las dos.

Un servidor puede fijar una sección para todos. En `.env.deploy`:

```
FIRMLAB_SECCION=colegio      # o universidad; vacío = cada alumno elige
```

Caddy sirve entonces `local-config.json` con `{"section":"colegio"}`, que la guía lee al arrancar:
la pestaña de la otra sección no aparece y sus páginas llevan al inicio de esta. Tampoco hay
portada: `#/`, `#/inicio` y el logo van directo a la sección (es lo más simple para una clase:
nadie ve una sección que no le toca). La API recibe la
misma variable: con `colegio`, PhD Radrigan responde siempre con las reglas de Colegio, aunque una
guía modificada pida otra cosa.

En un notebook con el lanzador: `firmlab start --seccion colegio` (lo recuerda en los arranques
siguientes; `--seccion libre` vuelve a las dos).

### Ocultar «Ármalo por mí» en Colegio (Etapa 28.1.2)

En el banco de Colegio la ayuda principal es «Siguiente paso», que pone una pieza o un cable por vez
con su explicación. «Ármalo por mí» arma todo de una vez; un curso lo puede ocultar para todos:

```
FIRMLAB_ARMALO=no            # vacío = cada docente decide en «Para docentes»
```

Caddy lo agrega a `local-config.json` (`"buildForMe":"no"`). Sin servidor (Lite en cada equipo), el
docente lo oculta en ese navegador desde «Para docentes» → «El banco en clase», con el modo docente.

### Permitir el kit LiPo en Colegio (línea T, T2c.3)

Apagado de fábrica. Con esta línea, el ventilador (COL-13) ofrece una variante con batería LiPo de 1 a
3 celdas y PhD Radrigan explica su montaje; sigue sin explicar cómo cargarla, abrirla o repararla:

```
FIRMLAB_LIPO=si              # vacío o no = solo el portapilas de 3 pilas AA
```

Caddy lo agrega a `local-config.json` (`"lipo":"si"`) y la API lee la misma variable: es lo único que
cambia las reglas del tutor. Después, corre `make assistant-index` para sumar el texto del kit al índice.
Lee antes las condiciones en [colegio.md](colegio.md).

### Qué no hacen estas opciones

«Ármalo por mí» es una ayuda de presentación, no un control de acceso: quien sabe la dirección de una página de
Universidad en una guía sin la sección fija puede abrirla. Lo que sí se aplica en el servidor son las
reglas del tutor (arriba) y quién ve las soluciones de Colegio (`FIRMLAB_DOCENTES`, en
[colegio.md](colegio.md)).

## Medir de nuevo

```
sh tools/loadtest/run.sh small compile emulate    # sube el número de alumnos hasta que algo falla
sh tools/loadtest/run.sh medium tutor
```

`tools/loadtest/load.js` (k6 2.4.0, en Docker) simula alumnos que compilan cada uno o dos
minutos, miran el emulador 30 segundos o le preguntan a PhD Radrigan cada dos a cuatro minutos. Un
umbral falla cuando un alumno lo notaría:

| Función | Umbral (p95) |
|---|---|
| Compilar | Menos de 60 s y menos de 5 % de «busy» |
| Emular | Listo en menos de 15 s y menos de 5 % de «busy» |
| PhD Radrigan | Primera palabra en menos de 90 s y menos de 10 % de «busy» |

Los resultados quedan en `.cache/loadtest/results.tsv`. Corre la prueba sola: usa toda la
máquina, igual que la evaluación del asistente.
