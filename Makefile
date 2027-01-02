# FirmLab: atajos sobre docker compose. Requiere Docker con el plugin compose.
export UID := $(shell id -u)
export GID := $(shell id -g)
# El runner lanza contenedores con el Docker del host: necesita la ruta real del repo y el grupo
# del socket (infra/compose.yaml, servicio runner).
export REPO_HOST := $(CURDIR)
# GNU stat (Linux, WSL) or BSD stat (macOS).
export DOCKER_GID := $(shell stat -c %g /var/run/docker.sock 2>/dev/null || stat -f %g /var/run/docker.sock 2>/dev/null || echo 0)
COMPOSE := docker compose -f infra/compose.yaml
# Etapa 11.10: where the assistant's model runs. Detected (cpu unless a GPU path is ready), or forced:
# make web-ai LLM_BACKEND=nvidia|amd|vulkan|native|cpu. Each mode is an override in infra/llm/.
LLM_BACKEND ?= $(shell sh tools/doctor.sh --backend 2>/dev/null || echo cpu)
ifeq ($(filter $(LLM_BACKEND),cpu nvidia amd vulkan native),)
$(error LLM_BACKEND=$(LLM_BACKEND): usa cpu, nvidia, amd, vulkan o native)
endif
# GPU device groups of the host, for LLM_BACKEND=amd|vulkan (Debian defaults when absent).
export RENDER_GID ?= $(shell getent group render 2>/dev/null | cut -d: -f3)
export VIDEO_GID ?= $(shell getent group video 2>/dev/null | cut -d: -f3)
AI := $(COMPOSE) $(if $(filter-out cpu,$(LLM_BACKEND)),-f infra/llm/$(LLM_BACKEND).yaml)
PANDOC  := pandoc/core:3.6.4
COURSES := firmware-v9 pcb-v12
WEB     := $(COMPOSE) run --rm --no-deps web
FW      := $(COMPOSE) run --rm build-worker
LAB     ?= 02-led

.PHONY: lab-kits lab-kits-faults lab-kits-check esp-idf-labs tutorial-steps tutorial-clips handbook-figures figures videos guia variants handbook-idf parts parts-fixtures help doctor release launcher-test images bootstrap start stop up web check build blocks-test blocks-build mqtt-up mqtt-down mqtt-check uno-gold host-tests fw esp-labs-deps spike-qemu spike-renode theory theory-pdf handbook-pdf tutorial-videos api api-test kicad-ref runner runner-test stm32 uno uno-fixtures wasm-drivers web-ai assistant-ready assistant assistant-models assistant-index assistant-eval assistant-eval-extended assistant-eval-colegio assistant-synth deploy-config deploy-build deploy-up deploy-down deploy-status deploy-logs deploy-check deploy-doctor deploy-ca deploy-test-auth backup restore codegen-examples schematic-check

help:
	@echo "make release VERSION=x.y.z  archivos de una versión en dist/release (local, no publica)"
	@echo "make doctor      qué tiene este equipo, qué va a funcionar y qué falta (y el LLM_BACKEND)"
	@echo "make bootstrap   descarga todo lo necesario una vez (imágenes, dependencias, toolchain ESP32)"
	@echo "make start       instala lo que falte, enciende FirmLab y lo abre (make stop lo apaga)"
	@echo "make web         guía en modo desarrollo: http://localhost:5180"
	@echo "make check       nombre FirmLab + typecheck + lint + tests de la web y de los paquetes"
	@echo "make build       build estático de la web en apps/web/dist"
	@echo "make theory      regenera la teoría (packs/courses/*/theory) desde los handbooks LaTeX"
	@echo "make theory-pdf  PDF público de los handbooks para la vista Libro (Docker; VARIANT=private: copia del dueño)"
	@echo "make api         API en http://localhost:8000/api (ERC/DRC y componentes; también lo levanta make web)"
	@echo "make api-test    tests del API con KiCad 10 real"
	@echo "make runner      runner en http://localhost:8001/api (compila y emula; también lo levanta make web)"
	@echo "make wasm-drivers los .wasm de referencia de los labs de sensores de la ESP32 (wasi-sdk)"
	@echo "make runner-test tests del runner; RUNNER_DOCKER_TESTS=1 compila y emula de verdad"
	@echo "make codegen-examples  genera los proyectos de ejemplo del generador de código y los compila"
	@echo "make schematic-check   KiCad 10 revisa (ERC) los esquemáticos de ejemplo y su netlist es la de FirmLab"
	@echo "make stm32 LAB=ST-26   compila un lab ST-2x del handbook para la NUCLEO-G474RE"
	@echo "make uno LAB=UNO-01    compila un lab UNO-0x para el Arduino Uno R3 (.hex para avr8js)"
	@echo "make variants          compila las variantes de framework (Arduino-ESP32, STM32duino) en Docker"
	@echo "make handbook-idf      compila los labs ESP-2x del handbook con ESP-IDF 5.5.5 en Docker"
	@echo "make parts             compila los ejemplos por pieza y los labs-proyecto (Etapa 23)"
	@echo "make uno-fixtures      los .hex de UNO, OBJ, COL, SYS y de fixtures/ (TWI) para los tests de avr8js (packages/sim-core)"
	@echo "make web-ai      como make web, más el asistente (Ollama local); baja los modelos la primera vez"
	@echo "make assistant-models   baja los modelos del asistente a .cache/ollama (única vez, con Internet)"
	@echo "make assistant-index    arma el índice del asistente (handbooks y código de los labs)"
	@echo "make assistant-eval     30 preguntas del curso, sin Internet; informe en .cache/assistant/"
	@echo "make assistant-eval-colegio  PhD Radrigan en Colegio: 47 casos (solución, red eléctrica, datos personales…)"
	@echo "make assistant-eval-extended  173 casos de Dr. Siete (ejemplos, tareas, alcance, enlaces, placa; ~3 h en CPU)"
	@echo "                    EVAL_ARGS='--sample 24 --out NOMBRE' compara rápido; '--set all' suma las preguntas sintéticas"
	@echo "make assistant-synth  genera preguntas sintéticas desde los handbooks (eval_synthetic.json; revísalas)"
	@echo "make deploy-config  crea y revisa .env.deploy (servidor: dirección, TLS, login, asistente)"
	@echo "make deploy-build   compila la web para producción"
	@echo "make deploy-up      levanta la guía en el servidor (Caddy + API + runner [+ login] [+ asistente])"
	@echo "make deploy-check   prueba la guía desplegada a través del proxy"
	@echo "make deploy-down | deploy-status | deploy-logs"
	@echo "make backup         respalda configuración, certificados e índice; make restore FILE=…"
	@echo "make kicad-ref   regenera los proyectos KiCad de referencia y sus vistas (packs/courses/pcb-v12/kicad)"
	@echo "make guia                        la guía de uso en PDF (docs/guia-de-uso.pdf), con capturas nuevas"
	@echo "make tutorial-videos [TUTORIAL=id]   videos de los tutoriales de KiCad, desde los estados de cada paso"
	@echo "make tutorial-steps TUTORIAL=id  tutorial visual: estados revisados por KiCad, capturas de su ventana e imágenes"
	@echo "make tutorial-clips [TUTORIAL=id]  los clips cortos de esos tutoriales (después de tutorial-steps)"
	@echo "make host-tests  tests C++ de esp-labs (sin placa)"
	@echo "make fw LAB=02-led   compila un lab de esp-labs"
	@echo "make esp-labs-deps   baja las librerías de los labs de esp-labs (para el runner)"
	@echo "make spike-qemu LAB=01-hello   ejecuta un lab compilado en QEMU ESP32-S3 (15 s)"
	@echo "make spike-renode  compila y ejecuta el blinky del STM32G474 en Renode"

# The images come from infra/images.tsv, the same list the launcher reads (firmlab install).
images:
	@grep -v '^#' infra/images.tsv | while IFS='	' read -r tag file context profile; do \
	  [ -n "$$tag" ] || continue; [ "$$tag" != "$(IMAGES_SKIP)" ] || continue; echo "docker build -t $$tag ($$profile)"; \
	  docker build -q -t "$$tag" -f "$$file" "$$context" || exit 1; done
	docker pull $(PANDOC)

# Todo lo que necesita red, de una vez. Después `make web/check/build/fw` funcionan sin Internet.
bootstrap: images
	$(WEB) pnpm install --frozen-lockfile
	$(COMPOSE) run --rm -T -w /repo build-worker sh tools/toolchains.sh
	@touch .cache/bootstrap.ok

# Everything in one step: bootstrap if it was never finished, FirmLab in the background, and the browser.
start:
	@sh tools/start.sh

up:
	$(COMPOSE) --profile web up -d web api runner

stop:
	$(COMPOSE) --profile web stop web api runner

web:
	$(COMPOSE) --profile web up web api runner

api:
	$(COMPOSE) --profile api up api

# KICAD_REQUIRED: en la imagen de KiCad no se omite ninguna prueba (apps/api/tests/conftest.py).
API_RUN := $(COMPOSE) run --rm --no-deps -T -e KICAD_REQUIRED=1 api
api-test:
	$(API_RUN) python3 -m pytest

runner:
	$(COMPOSE) --profile runner up runner

doctor:
	@sh tools/doctor.sh

# Etapa 12.4: los archivos de una versión en dist/release/<versión> (local: no publica nada).
release:
	sh tools/release.sh

# Etapa 12.3: tests del lanzador (firmlab), en Go dentro de Docker.
launcher-test:
	docker run --rm -u $$(id -u):$$(id -g) -e HOME=/tmp -e GOCACHE=/tmp/gocache -v $(CURDIR):/repo -w /repo/tools/launcher golang:1.27.4-alpine sh -c 'test -z "$$(gofmt -l .)" && go vet ./... && go test ./...'

# Asistente (docs/asistente.md). Ollama queda en la red interna `llm`, sin Internet.

# Etapa 15: one command. The models are downloaded the first time (~7 GB, the only step that needs
# the Internet; they live in .cache/ollama, never in git) and the index is rebuilt when stale.
ASSISTANT_MODEL ?= qwen3.5:9b
ASSISTANT_EMBED_MODEL ?= qwen3-embedding:0.6b
model_manifest = .cache/ollama/manifests/registry.ollama.ai/library/$(subst :,/,$(1))

web-ai: assistant-ready
	@echo "LLM_BACKEND=$(LLM_BACKEND)"
	$(AI) --profile web --profile ollama up web api runner ollama

assistant-ready:
	@if [ -f "$(call model_manifest,$(ASSISTANT_MODEL))" ] && [ -f "$(call model_manifest,$(ASSISTANT_EMBED_MODEL))" ]; then \
	  echo "modelos del asistente: ya están en .cache/ollama"; \
	else $(MAKE) assistant-models; fi
	$(AI) --profile ollama up -d ollama
	$(AI) run --rm --no-deps -T api python3 -m firmlab_api.assistant.index --if-stale

assistant:
	$(AI) --profile ollama up ollama

assistant-models:
	$(AI) --profile ollama-pull run --rm -T ollama-pull

assistant-index:
	$(AI) --profile ollama up -d ollama
	$(AI) run --rm --no-deps -T api python3 -m firmlab_api.assistant.index

assistant-eval:
	$(AI) --profile ollama up -d ollama
	$(AI) --profile ollama --profile assistant-eval run --rm -T assistant-eval

# EVAL_ARGS: --out NAME, --only CATEGORY, --limit N. EVAL_ENV: -e … for a comparison run (other
# model, or an older copy of the package: docs/asistente.md).
assistant-eval-extended:
	$(AI) --profile ollama up -d ollama
	$(AI) --profile ollama --profile assistant-eval run --rm -T $(EVAL_ENV) assistant-eval python3 /repo/apps/api/firmlab_api/assistant/evaluate_extended.py $(EVAL_ARGS)

# Etapa 24.5: PhD Radrigan in Colegio (solution, off-topic, mains, personal data…).
assistant-eval-colegio:
	$(AI) --profile ollama up -d ollama
	$(AI) --profile ollama --profile assistant-eval run --rm -T assistant-eval python3 -m firmlab_api.assistant.evaluate_colegio

assistant-synth:
	$(AI) --profile ollama up -d ollama
	$(AI) --profile ollama --profile assistant-eval run --rm -T $(EVAL_ENV) assistant-eval python3 /repo/apps/api/firmlab_api/assistant/synth_questions.py $(SYNTH_ARGS)

runner-test:
	$(COMPOSE) run --rm --no-deps -T -e RUNNER_DOCKER_TESTS=$(RUNNER_DOCKER_TESTS) runner python3 -m pytest

# Un lab ST-2x del handbook en el proyecto tipo CubeMX (packs/firmware/nucleo-g474re); el ELF
# queda en .pio/build/nucleo_g474re/. Lo mismo que hace el runner, sin aislamiento.
ST_ENTRY = $(shell grep -m1 -oE '^void [a-z_0-9]+\(void\)' $(HANDBOOK_LABS)/$(LAB)/main.c | sed -E 's/void ([a-z_0-9]+).*/\1/')
HANDBOOK_LABS := packs/courses/firmware-v9/source/lab_projects/09_expanded
stm32:
	mkdir -p packs/firmware/nucleo-g474re/src/lab
	cp $(HANDBOOK_LABS)/$(LAB)/main.c packs/firmware/nucleo-g474re/src/lab/lab.c
	$(COMPOSE) run --rm -T -e LAB_ENTRY=$(ST_ENTRY) -w /repo/packs/firmware/nucleo-g474re build-worker pio run

# Un lab UNO-0x del Arduino Uno R3 (packs/firmware/arduino-uno-r3); el .hex queda en
# .pio/build/uno/firmware.hex. Lo mismo que hace el runner, sin aislamiento.
uno:
	mkdir -p packs/firmware/arduino-uno-r3/src
	cp packs/firmware/arduino-uno-r3/labs/$(LAB)/src/main.cpp packs/firmware/arduino-uno-r3/src/main.cpp
	$(COMPOSE) run --rm -T -w /repo/packs/firmware/arduino-uno-r3 build-worker pio run

# The five labs' .hex for the avr8js tests (packages/sim-core/fixtures/uno). Offline: the
# platform comes from `make bootstrap`.
# Etapa 17.5: los .wasm de referencia de los labs SEN-0x (perfil Lite), con wasi-sdk.
wasm-drivers:
	docker image inspect firmlab/wasm-worker:dev >/dev/null 2>&1 || docker build -t firmlab/wasm-worker:dev -f infra/docker/wasm-worker.Dockerfile infra/docker
	tools/wasm/build-drivers.sh

# Etapa 22: las variantes de framework (Arduino-ESP32, STM32duino), cada una en su entorno, sin red.
variants:
	tools/variants/build.sh

# Etapa 23: los ejemplos por pieza (packs/firmware/parts) en cada framework; parts-fixtures copia
# además los .hex del Uno que corren la ficha de cada pieza y las pruebas de sim-core
# (packages/sim-core/fixtures/parts). Los labs-proyecto OBJ-0x los compila make variants.
parts:
	tools/parts/build.sh

parts-fixtures:
	FIXTURES=1 tools/parts/build.sh

# Línea P: los kits de los labs. lab-kits-faults compila los programas del Uno con su falla; lab-kits escribe los datos y lo
# que hace cada falla; lab-kits-check los repite y compara. esp-idf-labs compila MOD y POT con ESP-IDF.
KITS_TEST := cd packages/sim-core && npx vitest run src/kits
lab-kits-faults:
	tools/lab-kits/faults.sh
	tools/lab-kits/hangs.sh

lab-kits:
	$(COMPOSE) run --rm --no-deps -T -e UPDATE_KITS=1 web sh -c '$(KITS_TEST)'

lab-kits-check:
	$(COMPOSE) run --rm --no-deps -T -e CHECK_KITS=1 web sh -c '$(KITS_TEST)'

esp-idf-labs:
	tools/variants/esp-idf.sh

# Los labs ESP-2x del handbook con ESP-IDF 5.5.5 (la matriz los marca ✅ solo si compilan).
handbook-idf:
	tools/variants/handbook-idf.sh

# GOLD-BLOCKS lleva los drivers de packs/blocks: lo compila make uno-gold.
uno-fixtures:
	$(COMPOSE) run --rm -T -w /repo/packs/firmware/arduino-uno-r3 build-worker sh -c '\
	  set -e; mkdir -p src; for lab in labs/UNO-* labs/OBJ-* labs/COL-* labs/SYS-*; do id=$$(basename $$lab); \
	  cp $$lab/src/main.cpp src/main.cpp; pio run -s; \
	  cp .pio/build/uno/firmware.hex /repo/packages/sim-core/fixtures/uno/$$id.hex; done; \
	  mkdir -p /repo/packages/sim-core/fixtures/uno/lipo; for n in 1 2 3; do \
	  sed "s/const int CELDAS = [0-9];/const int CELDAS = $$n;/" labs/COL-13/lipo/main.cpp > src/main.cpp; pio run -s; \
	  cp .pio/build/uno/firmware.hex /repo/packages/sim-core/fixtures/uno/lipo/COL-13-$${n}S.hex; done; \
	  for fx in fixtures/*; do id=$$(basename $$fx); [ $$id = GOLD-BLOCKS ] && continue; \
	  cp $$fx/src/main.cpp src/main.cpp; pio run -s; \
	  cp .pio/build/uno/firmware.hex /repo/packages/sim-core/fixtures/uno/$$id.hex; done'

kicad-ref:
	$(COMPOSE) run --rm --no-deps -T -w /repo/packs/courses/pcb-v12/kicad api sh build.sh

# Etapa 20.4: los proyectos que escribe el generador de código, compilados con su toolchain.
codegen-examples:
	nice sh tools/codegen/build-examples.sh

# Etapa 20.5: el esquemático exportado, revisado por KiCad (imagen kicad/kicad:10.0.8-full).
schematic-check:
	nice sh tools/schematic/kicad-check.sh

check:
	@sh tools/check-brand.sh
	@sh tools/check-public.sh
	$(WEB) pnpm -r run check

# La tabla «Cifras» de docs/avance.md, contada de nuevo (corre antes make build para el peso).
figures:
	@sh tools/figures.sh

# Etapa 16.2: la biblioteca de bloques (packs/blocks, docs/bloques.md). blocks-test corre las
# pruebas en el computador (C portable con gcc y los bloques Python con pytest), sin red;
# blocks-build compila cada bloque ESP-IDF para la ESP32-S3 (BLOCKS="id …" para algunos). La
# compilación es pesada: no la corras en paralelo con make check.
blocks-test:
	sh tools/blocks/host-tests.sh

blocks-build:
	sh tools/blocks/build-esp32.sh $(BLOCKS)

# Mosquitto para las placas reales (Etapa 16.6), del bloque mosquitto-broker: escucha en el 1883
# de este computador. mqtt-check publica y recibe un mensaje retenido dentro del contenedor.
MQTT := docker compose -p firmlab-mqtt -f packs/blocks/mosquitto-broker/compose.yaml
mqtt-up:
	$(MQTT) up -d
mqtt-down:
	$(MQTT) down
mqtt-check:
	$(MQTT) exec -T mosquitto mosquitto_pub -t firmlab/prueba -m hola -r -q 1
	$(MQTT) exec -T mosquitto mosquitto_sub -t 'firmlab/#' -C 1 -W 5 -v
	$(MQTT) exec -T mosquitto mosquitto_pub -t firmlab/prueba -r -n

# La prueba de oro (16.3): los drivers de los bloques compilados para el Uno; el .hex queda en
# packages/sim-core/fixtures/uno/GOLD-BLOCKS.hex y lo corre src/avr/gold.test.ts en avr8js.
uno-gold:
	$(COMPOSE) run --rm -T -w /repo build-worker sh tools/blocks/uno-gold.sh

build:
	$(WEB) pnpm --filter web build

host-tests:
	$(FW) sh tools/host-tests.sh

fw:
	$(FW) pio run -d labs/$(LAB)

# Etapa 27: las librerías de los labs de esp-labs (Adafruit ST7789 y GFX, BusIO…) en la caché
# compartida upstream/esp-labs/.pio/libdeps/<lab>, que el runner monta de solo lectura (sus
# compilaciones no tienen red). Sin esto, un lab con lib_deps no compila en el runner.
ESP_LABS_DEPS ?= $(shell python3 -I -c 'import json; print(" ".join(l["id"] for t in json.load(open("upstream/esp-labs/labs.json"))["tracks"] for l in t["labs"] if l.get("buildable")))')
esp-labs-deps:
	$(FW) sh -c 'for lab in $(ESP_LABS_DEPS); do pio pkg install -d labs/$$lab || exit 1; done'

spike-qemu: fw
	$(COMPOSE) run --rm emulator-qemu packs/emulators/qemu-esp32s3/run.sh upstream/esp-labs/labs/$(LAB)/.pio/build/$(LAB) 15

RENODE_SPIKE := packs/emulators/renode-stm32g474/spike
spike-renode:
	$(COMPOSE) run --rm -w /repo/$(RENODE_SPIKE) build-worker arm-none-eabi-gcc -mcpu=cortex-m4 -mthumb \
	  -mfloat-abi=hard -mfpu=fpv4-sp-d16 -O1 -nostdlib -ffreestanding -T link.ld -o blinky.elf blinky.c
	$(COMPOSE) run --rm emulator-renode renode --disable-gui --plain -P -1 -e "include @/work/spike/run.resc"

# Teoría: LaTeX → (content-tools prepare) archivo plano + TikZ → (host: pdflatex + pdftocairo) SVG
# → (pandoc, sin red) AST → (content-tools convert) JSON por unidad. El resultado se commitea: la web
# no necesita pandoc ni LaTeX para compilar.
theory:
	$(WEB) node packages/content-tools/src/cli.ts prepare
	docker run --rm -u $(UID):$(GID) --network none -e HOME=/tmp -v $(CURDIR):$(CURDIR) -w $(CURDIR) \
	  firmlab/texlive:dev packages/content-tools/tikz-to-svg.sh
	for c in $(COURSES); do \
	  docker run --rm -u $(UID):$(GID) --network none -v $(CURDIR)/packs/courses/$$c/source:/data:ro \
	    -v $(CURDIR)/.cache/theory/$$c:/work -w /data $(PANDOC) /work/flat.tex -f latex -t json -o /work/pandoc.json || exit 1; \
	done
	$(WEB) node packages/content-tools/src/cli.ts convert

# The handbooks' PDF for the theory reader's Book view (docs/teoria.md): latexmk in Docker, public
# variant without the excluded figures (the build fails if one is read). VARIANT=private: the
# owner's copy with them, never served.
theory-pdf:
	docker run --rm -u $(UID):$(GID) --network none -e HOME=/tmp -e VARIANT=$(or $(VARIANT),public) \
	  -v $(CURDIR):$(CURDIR) -w $(CURDIR) firmlab/texlive:dev packages/content-tools/theory-pdf.sh $(BOOK)
	$(WEB) node apps/web/tools/theory/check-public-pdf.mjs

handbook-pdf: theory-pdf

# Etapa 28.1, Parte B: los videos de demostración (tools/videos/README.md). Graba la plataforma que
# corre en VIDEOS_URL (por defecto la local, 5180) en inglés con Playwright, narra con Kokoro (local)
# y codifica con ffmpeg, todo en Docker. VIDEOS="v1 v4" graba solo esos.
videos:
	tools/videos/grabar.sh $(VIDEOS)

# La guía de uso en PDF (tools/guia/README.md), con capturas de la plataforma que corre en GUIA_URL.
guia:
	sh tools/guia/armar.sh $(CAPTURAS)

# Videos de los tutoriales de KiCad (docs/kicad.md §videos): film.py arma el de un tutorial visual con las
# imágenes y las instrucciones de sus pasos (<id>/steps.json y <id>/views); render.py, el de uno que solo
# tiene video.json. ffmpeg une los cuadros. Salida: .cache/tutorial-videos/public.
TUTORIAL_VIDEOS := $(sort $(patsubst packs/courses/pcb-v12/kicad/tutorials/%/,%,$(dir $(wildcard \
  packs/courses/pcb-v12/kicad/tutorials/*/steps.json packs/courses/pcb-v12/kicad/tutorials/*/video.json))))
KICAD_TUT := docker run --rm -u $(UID):$(GID) --network none -e HOME=/tmp -v $(CURDIR):/repo \
  -w /repo/packs/courses/pcb-v12/kicad/tutorials --entrypoint python3 firmlab/kicad-worker:dev
tutorial-videos:
	@for t in $(or $(TUTORIAL),$(TUTORIAL_VIDEOS)); do \
	  if [ -f packs/courses/pcb-v12/kicad/tutorials/$$t/steps.json ]; then s=film.py; else s=render.py; fi; \
	  $(KICAD_TUT) $$s $$t /repo/.cache/tutorial-videos/work/$$t 2>&1 | grep -v "Debug:" || exit 1; \
	  docker run --rm -u $(UID):$(GID) --network none -v $(CURDIR)/.cache/tutorial-videos/work/$$t:/w -w /w \
	    --entrypoint sh jrottenberg/ffmpeg:6.1-ubuntu encode.sh || exit 1; \
	done
	$(KICAD_TUT) publish.py /repo/.cache/tutorial-videos $(or $(TUTORIAL),$(TUTORIAL_VIDEOS))

# Tutoriales visuales (<id>/steps.json) y «Encuentra la falla» (find-the-fault/cases.json): build.py arma el proyecto de cada paso y exige el ERC/DRC previsto,
# gui/run.sh abre esos proyectos en KiCad 10 dentro de un contenedor (Xvfb, sin red) y guarda su ventana,
# views.py deja en <id>/views las imágenes, los ZIP y sus medidas. SHOTS="a b" repite solo esas capturas.
tutorial-steps:
	@ls packs/courses/pcb-v12/kicad/tutorials/$(TUTORIAL)/steps.json packs/courses/pcb-v12/kicad/tutorials/$(TUTORIAL)/cases.json 2>/dev/null | grep -q . || { echo "falta TUTORIAL=id"; exit 1; }
	$(KICAD_TUT) build.py states $(TUTORIAL)
	@if [ -f packs/courses/pcb-v12/kicad/tutorials/$(TUTORIAL)/shots.py ]; then \
	  packs/courses/pcb-v12/kicad/tutorials/gui/run.sh $(TUTORIAL) $(SHOTS); fi
	$(KICAD_TUT) build.py views $(TUTORIAL)
	$(KICAD_TUT) ui_names.py

# Las 30 capturas del handbook y las 5 del apéndice H: ventanas de KiCad con los proyectos de los 16 tutoriales
# (antes: make tutorial-steps de cada uno). Después: make theory y make theory-pdf.
handbook-figures:
	packs/courses/pcb-v12/kicad/tutorials/gui/run.sh handbook $(SHOTS)
	$(KICAD_TUT) handbook/figures.py /repo/.cache/tutorial-shots

VISUAL_TUTORIALS := $(patsubst packs/courses/pcb-v12/kicad/tutorials/%/shots.py,%,$(wildcard packs/courses/pcb-v12/kicad/tutorials/*/shots.py))
tutorial-clips:
	@for t in $(or $(TUTORIAL),$(VISUAL_TUTORIALS)); do \
	  ids=$$($(KICAD_TUT) clips.py $$t /repo/.cache/tutorial-shots /repo/.cache/tutorial-videos) || { echo "$$ids"; exit 1; }; \
	  for c in $$ids; do docker run --rm -u $(UID):$(GID) --network none -v $(CURDIR)/.cache/tutorial-videos/work/$$c:/w -w /w \
	    --entrypoint sh jrottenberg/ffmpeg:6.1-ubuntu encode.sh || exit 1; done; \
	  [ -z "$$ids" ] || $(KICAD_TUT) publish.py /repo/.cache/tutorial-videos $$ids || exit 1; done

# ---------------------------------------------------------------- despliegue (docs/despliegue.md)
# Todo se configura en .env.deploy; make lo lee para elegir los perfiles (login, asistente).
DEPLOY_ENV ?= .env.deploy
-include $(DEPLOY_ENV)
DEPLOY_PROFILES := --profile deploy $(if $(filter oidc,$(AUTH)),--profile auth) $(if $(filter on,$(ASSISTANT)),--profile ollama)
DEPLOY_PRESET ?= none
DEPLOY := docker compose -f infra/compose.yaml $(if $(filter small medium large,$(DEPLOY_PRESET)),-f infra/presets/$(DEPLOY_PRESET).yaml) --env-file $(DEPLOY_ENV) $(DEPLOY_PROFILES)

deploy-config:
	@sh tools/deploy/config.sh $(DEPLOY_ENV)

deploy-build: build

deploy-up: deploy-config
	mkdir -p .cache/deploy/caddy-data .cache/deploy/caddy-config
	$(DEPLOY) up -d
	@sh tools/deploy/smoke.sh $(PUBLIC_URL) $(ASSISTANT) $(AUTH) || echo "Algunas pruebas fallaron: make deploy-logs"

deploy-down:
	$(DEPLOY) down

deploy-status:
	$(DEPLOY) ps

deploy-logs:
	$(DEPLOY) logs --tail=100 -f

deploy-check:
	@sh tools/deploy/smoke.sh $(PUBLIC_URL) $(ASSISTANT) $(AUTH)

# Etapa 12.6: ¿alcanza este equipo para el preset elegido? (CPU, memoria, disco, GPU, configuración)
deploy-doctor:
	@sh tools/deploy/doctor.sh $(DEPLOY_ENV)

# La CA interna de Caddy (TLS_MODE=internal): instalarla en los equipos del laboratorio.
deploy-ca:
	@f=.cache/deploy/caddy-data/caddy/pki/authorities/local/root.crt; \
	if [ -f $$f ]; then echo "Instala en los navegadores del laboratorio: $(CURDIR)/$$f"; openssl x509 -in $$f -noout -subject -enddate 2>/dev/null || true; \
	else echo "Todavía no hay CA interna: make deploy-up con TLS_MODE=internal la crea."; fi

backup:
	@BACKUP_DIR=$(BACKUP_DIR) BACKUP_KEEP=$(BACKUP_KEEP) BACKUP_MODELS=$(BACKUP_MODELS) sh tools/deploy/backup.sh

restore:
	@sh tools/deploy/restore.sh $(FILE)

# Prueba el login de punta a punta con un proveedor OIDC falso (solo en este equipo).
deploy-test-auth:
	sh tools/deploy/test-auth.sh
