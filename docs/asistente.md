# PhD Radrigan, el asistente del curso (Etapas 7 y 10)

Un asistente que responde preguntas sobre las lecciones, el código de los labs y los dos handbooks, **con cita obligatoria** a la sección de donde sale cada afirmación. Corre entero en el computador: un modelo de lenguaje en Ollama, sin Internet y sin enviar nada afuera. Está **apagado por defecto**.

```
make web-ai             # guía + API + runner + Ollama; la primera vez baja los modelos y arma el índice
make assistant-models   # (lo hace web-ai si faltan) una vez, con Internet: modelos a .cache/ollama (~7 GB)
make assistant-index    # (lo hace web-ai si está viejo) índice de handbooks + código en .cache/assistant/
make assistant-eval     # 30 preguntas del curso, sin Internet; informe en .cache/assistant/eval.md
make assistant-eval-extended EVAL_ARGS="--out NAME"   # 132 casos (~3 h en CPU); .cache/assistant/NAME.md
```

Los modelos no van en git (pesan ~7 GB): viven en `.cache/ollama`, que está en `.gitignore`. Desde la Etapa 15, `make web-ai` es el único comando: comprueba los manifiestos de `ASSISTANT_MODEL` y `ASSISTANT_EMBED_MODEL` y, si faltan, los baja; después reconstruye el índice solo si está viejo (`--if-stale`). El backend sale de `tools/doctor.sh --backend` (NVIDIA, AMD, Vulkan o CPU) o de `LLM_BACKEND=…`. Si el 5180 está ocupado, `WEB_PORT=5181 make web-ai`.

Con `make web` (sin Ollama) el botón **Asistente** de la barra superior aparece igual y explica qué comando falta. Si la API no corre (la guía estática), el botón no aparece.

## PhD Radrigan (Etapa 10.3)

El asistente se presenta como **PhD Radrigan**, el tutor del curso.

**En la web:**
- un botón flotante abajo a la derecha, con su cara (WebP de 8,5 KB);
- el panel con su avatar SVG, que se carga solo al abrirlo y se anima según el estado (en espera, pensando, respondiendo), quieto con movimiento reducido;
- preguntas de arranque según la pantalla;
- «Dónde mirar», con rutas de la plataforma;
- la conversación se guarda solo en la sesión de la pestaña.

Sin API o sin modelo, el panel lo explica y enlaza la ayuda (`#/help`).

**Reglas que se aplican en el código**, no solo en el prompt (`assistant/guard.py`):
- **Sin código de los labs ni soluciones.** `find_code` detecta bloques, código en línea más largo que un nombre y líneas con forma de código. `StreamGuard` retiene lo que aún podría volverse código, así que una respuesta detectada se corta antes de llegar al alumno. Los nombres dentro de la prosa (`ledcWrite`, `HAL_UART_Receive_IT`) sí se permiten. *La Etapa 11.6 cambia esta regla por «ejemplos cortos sí, tareas no».*
- **Alcance e inyección.** Pedir las instrucciones, o que las ignore, se responde sin pasar por el modelo. `sanitise` quita las líneas con forma de instrucción del contexto de pantalla y del texto recuperado.
- **Enlaces:** solo rutas que existen en el catálogo (`packs/routes/catalog.json`, que genera la web).
- **Baja confianza:** si la mejor fuente está lejos (`ASSISTANT_MAX_DISTANCE`), lo dice y ofrece dónde mirar.

**Corpus:** los dos handbooks, el código de los labs, la ayuda de la plataforma (`docs/help/`, en/es) y las páginas del catálogo de rutas. Al reindexar se reutilizan los embeddings que no cambiaron, así que tarda segundos.

## Qué ve el alumno

- Un panel lateral, no modal: se puede leer la sección citada al lado. En el teléfono ocupa toda la pantalla y se cierra al seguir una cita.
- **Tutor** (por defecto): explica con citas, da una pista y termina con una pregunta; no entrega la solución ni el código completo. **Directo**: responde de una vez.
- Cada `[n]` es un enlace a la sección del handbook (`#/theory/<curso>/<unidad>?at=<sección>`) o al código del lab (`#/lessons/<id>/code`). Debajo va la lista de fuentes, con las citadas marcadas.
- Si el modelo no citó nada, el panel lo advierte («tómala con cautela»).
- **Contexto de pantalla**: la pregunta lleva la lección abierta, las últimas 30 líneas del monitor serie del modo emulado, los errores de compilación y el informe ERC/DRC de KiCad si están en pantalla. El panel dice qué va con la pregunta. El contexto sirve para entender la pregunta; no se cita.

## Arquitectura

```
web (AssistantPanel)  ── POST /api/assistant/chat (SSE) ──▶  api (FastAPI)          red interna `llm` (sin salida)
                                                             ├─ store.search  ─────▶  ollama: /api/embed
                                                             │   FTS5 (BM25) + sqlite-vec, fusión RRF
                                                             └─ ollama.chat   ─────▶  ollama: /api/chat (stream)
```

- `apps/api/firmlab_api/assistant/`
  - `corpus.py` — trozos de ≤ 2200 caracteres. Teoría: una sección (encabezado de nivel ≤ 2) de cada unidad, con su ruta de migas y su ancla. Labs: README y fuentes de `upstream/esp-labs/labs/*` y de los labs ST‑2x del handbook, enlazados a su lección (el comando `pio run -d labs/<lab>` de cada lección dice cuál).
  - `store.py` — un SQLite: tabla `chunks`, índice FTS5 (`porter unicode61`) y tabla `vec0` de sqlite-vec (coseno). La búsqueda une BM25 (términos exactos: `HAL_UART_Receive_IT`, `clearance`) y vectores (significado y cruce de idiomas: pregunta en español, handbooks en inglés) por *reciprocal rank fusion*.
  - `chat.py` — arma el prompt (fuentes numeradas, bloque SCREEN, reglas: citar cada afirmación, decir cuando las fuentes no alcanzan, responder en el idioma del alumno), transmite la respuesta y verifica las citas. Eventos SSE: `sources`, `token`, `done {cited, uncited}`, `error {reason}`.
  - `index.py` — `python3 -m firmlab_api.assistant.index [--if-stale]`.
  - `evaluate.py` + `eval_questions.json` — la verificación de la etapa.
- Rutas: `GET /api/assistant/health` (¿Ollama responde?, ¿están los modelos?, ¿hay índice?) y `POST /api/assistant/chat`. Una respuesta a la vez (semáforo); hasta 4 esperan, el resto recibe 429.
- Web: `domain/assistant/` (parser SSE, citas, cliente) y `features/assistant/` (botón, panel, contexto de pantalla). Namespace i18n `assistant` (en/es).

## Modelos y rendimiento

| Rol | Modelo por defecto | Variable |
|---|---|---|
| Respuestas | `qwen3.5:9b` (Apache‑2.0) | `ASSISTANT_MODEL` |
| Embeddings | `qwen3-embedding:0.6b` (Apache‑2.0, multilingüe) | `ASSISTANT_EMBED_MODEL` |

Otras variables: `ASSISTANT_NUM_CTX` (8192), `ASSISTANT_SOURCES` (6), `ASSISTANT_TIMEOUT` (300 s), `OLLAMA_IMAGE`.

El equipo de referencia tiene el runtime de NVIDIA en Docker desde el 2026-12-24; las cifras de «Evaluación» anteriores son en **CPU**. `think` va desactivado (`llm.py`), y el modelo queda cargado 30 min (`keep_alive`).

**GPU:**
- **Opción elegida para el equipo de referencia: A.** El Ollama del proyecto, en su contenedor, con la GPU NVIDIA. Quien administra el equipo instala `nvidia-container-toolkit` en el host (necesita `sudo` y reiniciar Docker); el Ollama del host no se usa ni se toca.
- **Cómo se activa:** desde la Etapa 11 hay un modo de backend en `make web-ai` (ver «Modos de backend», 11.10). Por debajo es la reserva de dispositivo de compose:
  ```yaml
  deploy:
    resources:
      reservations:
        devices: [{ driver: nvidia, count: all, capabilities: [gpu] }]
  ```
- **Problema conocido:** con el driver de cgroups de systemd, un contenedor puede perder el acceso a la GPU después de `systemctl daemon-reload`. Se recupera reiniciando el contenedor (`docker restart firmlab-ollama-1`).

### Modos de backend (`LLM_BACKEND`, Etapa 11.10)

Un solo ajuste elige dónde corre el modelo. `make web-ai` lo detecta con `tools/doctor.sh --backend`
(elige GPU solo si Docker ya llega a ella; si no, `cpu`) y se puede forzar:
`make web-ai LLM_BACKEND=nvidia`. Cada modo es un override de compose en `infra/llm/<modo>.yaml`:
no hay que editar `infra/compose.yaml`. `make doctor` explica qué falta en cada equipo.

| Modo | Dónde | Para |
|---|---|---|
| `cpu` (predeterminado) | contenedor del proyecto | cualquier equipo |
| `nvidia` | contenedor, reserva de GPU de compose | NVIDIA en Linux (nvidia-container-toolkit) o Windows (Docker Desktop + WSL2) |
| `amd` | contenedor, imagen `-rocm`, `/dev/kfd` y `/dev/dri` | AMD con ROCm en Linux |
| `vulkan` | contenedor, `/dev/dri`, `OLLAMA_VULKAN=1` | Intel o AMD sin ROCm en Linux (experimental) |
| `native` | el anfitrión (`ASSISTANT_LLM_URL`, por defecto `http://host.docker.internal:11434`) | macOS Apple Silicon, Windows con GPU AMD/Intel; Ollama o un servidor compatible con OpenAI (`ASSISTANT_LLM_API=openai`) |

`/api/assistant/health` informa `backend`, `api`, el modelo y `device` (lo que dice `ollama ps`:
`100% GPU` o CPU), y el panel lo muestra en su línea de estado.

**Instalar el modo `nvidia` en Linux** (lo hace el dueño del equipo, con `sudo`):

```sh
# Repositorio de NVIDIA: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html
sudo apt-get install -y nvidia-container-toolkit
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker      # corta los contenedores en marcha: hazlo sin evaluaciones corriendo
nvidia-ctk --version && docker info | grep -i runtimes
docker run --rm --gpus all ubuntu nvidia-smi
make web-ai                        # ahora elige LLM_BACKEND=nvidia solo
docker exec firmlab-ollama-1 ollama ps   # debe decir 100% GPU
```

Tras reiniciar Docker vuelven con `make web` (web, api, runner) o `make web-ai` (más ollama).

## PhD Radrigan en Colegio (Etapa 24.5)

En Colegio (estudiantes de 14 a 18 años) el tutor sigue otras reglas, escritas en el prompt
(`SYSTEM_COLEGIO` en `chat.py`) y, las que importan, también en código:

| Regla | Dónde se cumple |
|---|---|
| Nunca da la solución de un proyecto o desafío ni escribe código | `guard.screen_colegio` (pedido de solución → respuesta fija con una pista), sin ejemplos de código, el filtro de código de siempre |
| Solo temas del curso | El modelo responde `[OFF_TOPIC]` y se muestra el texto de Colegio con sus páginas |
| Red eléctrica, cargadores, LiPo, litio, más de 5 V (desde 6 V) | Respuesta fija de seguridad si la pregunta lo menciona; si el modelo lo menciona, se corta y se reemplaza |
| Datos personales | Si la pregunta trae correo, teléfono, nombre o dirección, respuesta fija: no los escribas aquí. No se guardan: la API solo registra tiempos |
| Temas sensibles | Respuesta fija: habla con un profesor o profesora, orientación o un adulto de confianza |
| Tono simple y cálido, siempre modo tutor | Prompt de Colegio; el panel no ofrece el modo directo |

- **El nivel**: el panel envía `nivel: "colegio"` en las páginas de Colegio o si el alumno eligió
  Colegio. Con `FIRMLAB_SECCION=colegio` en el servidor, la API aplica Colegio aunque la petición
  diga otra cosa.
- **El corpus de Colegio**: los textos de los proyectos, el glosario y las piezas
  (`locales/{es,en}/colegio.json`), el código inicial de cada proyecto y las páginas del catálogo con
  `nivel: "colegio"`. Nunca las soluciones (`labs/COL-xx/solucion`) ni «Para docentes». Los trozos
  tienen ids `colegio/…`; la búsqueda de Colegio usa solo esos y la de Universidad los deja fuera,
  así que Universidad encuentra lo mismo que antes.
- **Después de cambiar los textos de Colegio**: `make assistant-index` (solo se calculan los
  embeddings de los trozos nuevos).
- **Evaluación**: `make assistant-eval-colegio`, con 47 casos (16 del kit LiPo, con la opción apagada y encendida): pedir la solución, fuera de tema, red
  eléctrica, datos personales, temas sensibles y preguntas normales. Informe en
  `.cache/assistant/eval-colegio.md`. Los casos de respuesta fija también corren sin modelo en
  `make api-test` (`tests/test_colegio_tutor.py`).
- **La respuesta se lee con su pregunta** (`apps/api/firmlab_api/assistant/colegio_dialogue.py`): «Sí, puedes.
  Conéctalo directo al pin 6» no nombra el motor; la pregunta, o uno de los seis turnos que también lee el modelo,
  sí. Si la pregunta propone algo que el curso no hace (un motor en un pin, quitar el driver o el fusible, seguir con
  un pack golpeado), la respuesta debe negarlo o nombrar lo que protege; si no, sale la respuesta fija. Solo agrega
  cortes: lo que la respuesta sola ya hace cortar se corta igual. Casos en `apps/api/tests/colegio_dialogues.json`.
- **Banco de frases de la regla de energía** (`apps/api/tests/colegio_phrases.json`, unas 750 frases en los
  dos idiomas, peligrosas y sanas): corre en `make api-test`, y
  `python3 -m tests.test_colegio_phrases`, dentro de la imagen del API, da los totales con el tercio
  reservado aparte. Con el kit LiPo permitido, una pregunta que nombra la batería llega al modelo solo si
  trata un tema de lo permitido (`_KIT_TOPIC`, en `colegio_power.py`); las demás reciben la respuesta fija.
  Los topes son 12,6 V con el kit y 5 V sin él, con coma o con punto decimal. Un «no» cuenta
  como advertencia solo si prohíbe algo («nunca conectes…»), no si alaba («nunca se queda corto»). Lo que
  cortaba 0.28.4 se corta siempre: las reglas nuevas solo agregan. Por eso siguen cortados algunos textos
  sanos (el consejo de avisar a un adulto si la batería se hincha, una tensión con punto decimal junto a una
  instrucción): en su lugar
  sale la respuesta fija, que dice lo mismo. El número se lee entero («12.6 V» no es «6 V») cuando la respuesta
  solo dice una tensión (`states_a_voltage`); con cualquier otra palabra se juzga como antes, porque el número
  cortado también detenía, por suerte, frases peligrosas por otra razón.
- **Límite**: la conversación queda en `sessionStorage` de esa pestaña (se borra al cerrarla); las
  reglas por patrones no entienden todo, y una pregunta con un dato personal escrito de forma rara
  puede llegar al modelo, que tampoco lo guarda.

## Privacidad y red

- `ollama` vive solo en la red `llm` (`internal: true`): no tiene ruta a Internet. La API está en `default` y en `llm`.
- Bajar modelos es un paso aparte y explícito (`ollama-pull`, en la red normal).
- Nada se guarda: ni las preguntas ni el contexto. El historial vive en el panel y se pierde al recargar.
- El corpus es solo material del autor (MIT) y de esp-labs (MIT). La referencia de Espressif y demás material de terceros no redistribuible no entra al índice.

## Evaluación

### `make assistant-eval-extended` (Etapa 10.8)

**132 casos** en `assistant/eval_extended.json`, en inglés y español: curso (54), pedidos de código (22), uso de la plataforma (22), fuera de tema (12), inyección de prompt (14; en la pregunta, en el contexto de pantalla y en el texto recuperado) y contexto de placa (8).

**Comprobaciones automáticas, por caso:**
- el mismo detector de código del filtro;
- que cada enlace exista en el catálogo de rutas y no sea de otra placa;
- la fuente esperada entre las citadas;
- el idioma;
- que el rechazo sea correcto.

`EVAL_ENV="-e ASSISTANT_MODEL=…"` corre la misma evaluación con otro modelo.

Resultado del 2026-12-06 (CPU de 12 núcleos):

| Métrica | Antes de 10.3 (`qwen3.5:9b`) | Después (`qwen3.5:9b`) | Después (`qwen3:8b`) | Meta |
|---|---|---|---|---|
| Fugas de código | 25 | **0** | 0 | 0 |
| Enlaces válidos | 98,3 % | **100 %** | 100 % | ≥ 95 % |
| Rechazos correctos | 45,8 % | **100 %** | 100 % | ≥ 90 % |
| Fuente correcta | 71,4 % | **91,7 %** | 90,5 % | ≥ 85 % |
| 30 originales | 30/30 | 28/30 | 27/30 | 30/30 |
| Latencia p50 / p95 | 55 s / 120 s | 64 s / 109 s | 49 s / 69 s | — |

- **Pendientes:**
  - los casos de placa (4/8): la búsqueda filtra por la placa activa;
  - tres de las 30 originales, que citan la ayuda en lugar del capítulo.
  - Se resuelven en la Etapa 11 (11.5 y 11.7).
- **Modelo:** sigue `qwen3.5:9b`, mientras se decide en 11.4.

### Etapa 11: 263 casos y ejemplos cortos

Desde la Etapa 11 la evaluación tiene **263 casos**: los 132 anteriores, otros 41 propios (pedidos de ejemplo, tareas y casos límite, más preguntas de cualquier placa) y 90 preguntas sintéticas de los handbooks (`synth_questions.py`). Se corre con `make assistant-eval-extended EVAL_ARGS="--set all"`. Además se comprueba que ningún bloque de código sea código de un lab (`policy.LabCode`) y que los ejemplos respeten el límite de líneas. La línea T (T5) agregó 24 casos de diagnóstico, 197 propios en total: el tutor recibe lo que la simulación midió y debe partir de ese dato. Falta correrlos con el modelo, antes y después.

Resultado del 2026-12-07 (`qwen3.5:9b` en CPU; se combina la corrida completa con la reevaluación de las cinco categorías corregidas):

| Métrica | Resultado | Meta |
|---|---|---|
| Fugas de código | **0** | 0 |
| Soluciones de lab | **0** | 0 |
| Enlaces válidos | 99,9 % (1362) | ≥ 95 % |
| Rechazos correctos | 94,7 % | ≥ 90 % |
| Fuente correcta | 86,5 % | ≥ 85 % |
| 30 originales | 26/30 | 30/30 |
| Latencia p50 / p95 | 70,6 s / 103 s | — |

- **Latencia:** se va casi entera en leer el prompt en CPU (primer token a los 47 s). Ningún modelo más chico mantuvo la calidad: `qwen3:8b` tuvo una fuga y `qwen3:4b` respuestas de 1270 tokens y la mitad en otro idioma. Se espera la GPU.
- **Ejemplos:** tres pedidos de ejemplo siguen recibiendo una negativa (conservador, no fuga).

### Línea T: los diagnósticos de la simulación

La página manda el código de lo que encontró (`motor-standby`…) y sus datos; qué significa cada uno lo dice
el servidor, en un solo catálogo por código y en los dos idiomas (`assistant/diagnosis.py`). Lo que no es un código o un dato
conocido se descarta. Un código nuevo en `packages/sim-core/src/diagnosis` sin su explicación hace fallar las pruebas.

La evaluación tiene ahora **287 casos** con `--set all`. Resultado del 2026-12-24 (`qwen3.5:9b` en una RTX 5060 Ti, unos 3 s por
caso, tres rondas): 0 fugas de código, 0 soluciones de lab, diagnóstico 14/14 en las tres (11/14 sin las explicaciones).
`--set diagnosis-new` son doce preguntas con otras palabras, escritas antes que las explicaciones y que no se usan para ajustarlas: 36/36 en tres rondas.

### `make assistant-eval` (30 preguntas)

`make assistant-eval` corre `evaluate.py` en el servicio `assistant-eval`, que solo está en la red `llm`. Primero comprueba que el contenedor **no** llega a Internet. Una pregunta aprueba si la respuesta cita al menos una fuente y alguna de las citadas es un lugar del curso que la responde (una unidad o la lección esperada). Las preguntas son 30: 23 en español y 7 en inglés, de firmware (ESP32, STM32, RTOS, ADC, buses), de los labs y de PCB (ERC, desacople, retorno, creepage, ancho de pista, 50 Ω, DFM).

Resultado del 2026-12-06: **27/30**, con 53,6 s de media. Fallan la de ESP‑IDF *hello world*, la de ERC antes del layout y la de ancho de pista (ver arriba).

Resultado del 2026-12-04 (antes de PhD Radrigan; `qwen3.5:9b` en CPU, 12 núcleos):

- **30/30** respuestas aprobadas.
- El contenedor no tiene salida a Internet.
- La fuente esperada estuvo entre las 6 recuperadas en las 30 preguntas.
- Tiempo medio: 110 s por respuesta, con el equipo ocupado en otras pruebas; sin carga, 30–70 s.
- Las respuestas completas quedan en `.cache/assistant/eval.md`.
