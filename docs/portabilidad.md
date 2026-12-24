# Portabilidad: cualquier sistema operativo, cualquier GPU (Etapa 11.10)

Dos públicos:

- **Quien lee y hace los labs** solo necesita un navegador actual: Chrome, Firefox, Safari o Edge, en
  Windows, macOS, Linux, Android o iOS. La emulación del Arduino Uno (avr8js) corre en el navegador.
- **Quien levanta la plataforma** (el notebook de un docente, un PC del laboratorio, el servidor de
  la universidad) usa Docker y `make`. `make doctor` dice qué tiene el equipo, qué va a funcionar y
  qué falta, con el arreglo.

## Matriz de soporte

| Anfitrión | Estado | Cómo |
|---|---|---|
| Linux x86_64 | ✅ **verificado** (equipo de referencia: Docker 29.1.3, compose 5.8) | `make bootstrap && make web` |
| Linux arm64 | ⚠️ no verificado | ver «Imágenes multi-arquitectura» |
| Windows 10/11, Docker Desktop sobre WSL2 | ⚠️ no verificado | repo clonado **dentro** de WSL (`~/…`, no `/mnt/c`); `make` se corre en WSL |
| macOS Intel y Apple Silicon, Docker Desktop | ⚠️ no verificado | Apple Silicon: imágenes amd64 por Rosetta donde no haya arm64 |

| Navegador | Estado |
|---|---|
| Chromium (escritorio, 1280 y 390 px) | ✅ verificado en cada etapa |
| Firefox y WebKit (motor de Safari), 1280 y 390 px | ✅ verificados sin interfaz con Playwright 1.65.2 (2026-12-07): las páginas de la Etapa 11 sin errores de consola ni scroll horizontal, y UNO-02 compilado y corriendo en el navegador a ×1.0. Firefox sin GPU no crea WebGL: la vista 3D lo explica y las tarjetas describen cada parte |
| Safari en macOS/iOS, Edge, Android | ⚠️ no verificados en un equipo real |

## El lanzador `firmlab` (Etapa 12)

Un binario estático por destino (Go, sin dependencias), en cada release:

| Destino | Estado |
|---|---|
| linux/amd64 | ✅ verificado: el perfil Lite instalado y arrancado desde el archivo de release, sin red ni Docker (Alpine), y con Docker en el equipo de referencia |
| linux/arm64, darwin/amd64, darwin/arm64, windows/amd64, windows/arm64 | ⚠️ compilan y pasan `go vet`; **no probados en un equipo real** |

En macOS el binario no está firmado: la primera vez hay que abrir `FirmLab.command` con clic derecho → Abrir. En Windows, SmartScreen puede pedir confirmación.

## El asistente y la GPU: `LLM_BACKEND`

Un solo ajuste, que `make web-ai` detecta (`tools/doctor.sh --backend`) y que se puede forzar:
`make web-ai LLM_BACKEND=nvidia`. **CPU es lo predeterminado**: un equipo sin GPU sigue funcionando.
Cada modo es un override de compose en `infra/llm/<modo>.yaml`; nunca hay que editar
`infra/compose.yaml`.

| Modo | Dónde corre Ollama | Para | Estado |
|---|---|---|---|
| `cpu` | contenedor del proyecto | todo equipo sin GPU usable | ✅ verificado (tiempos en `docs/asistente.md`) |
| `nvidia` | contenedor del proyecto | NVIDIA en Linux (nvidia-container-toolkit) y en Windows (Docker Desktop + WSL2 + driver NVIDIA) | ⏳ Docker llega a la GPU en Linux (2026-12-24, RTX 5060 Ti); falta recorrer `make web-ai` entero. Windows, no verificado |
| `amd` | contenedor, imagen `ollama/ollama:<versión>-rocm` | AMD Radeon/Instinct en Linux con ROCm | ⚠️ no verificado |
| `vulkan` | contenedor, imagen normal, `/dev/dri` | Intel y AMD en Linux sin ROCm | ⚠️ no verificado (experimental en Ollama) |
| `native` | el anfitrión, fuera de Docker | macOS Apple Silicon (Docker no llega a Metal), Windows con GPU AMD/Intel, o quien prefiera instalarlo | ⚠️ no verificado |

El API habla con el modelo por un solo cliente (`apps/api/firmlab_api/assistant/llm.py`) que
entiende Ollama y cualquier servidor compatible con la API de OpenAI (llama.cpp `llama-server`, LM
Studio): `ASSISTANT_LLM_API=ollama|openai` y `ASSISTANT_LLM_URL`. `/api/assistant/health` dice qué
backend, modelo y dispositivo (GPU o CPU) está en uso.

`native` no toca un Ollama que ya exista en el anfitrión: solo es una dirección a la que conectarse.

## Lista de pruebas para un equipo no verificado

Para quien tenga a mano Windows, macOS, Linux arm64 o una GPU AMD/Intel. Anota la fecha, el equipo y
el resultado de cada punto, y devuélvelo para la tabla de arriba.

1. `git clone` (en Windows: dentro de WSL) y `make doctor`. Copia la salida completa.
2. `make bootstrap` (toolchains y dependencias; tarda). ¿Terminó sin errores?
3. `make web`, y abre http://localhost:5173 en el navegador:
   - la portada carga y el explorador 3D muestra las placas (ESP32-S3, Nucleo, Uno, Pi 5, Pi Zero 2 W);
   - una lección del Arduino Uno: «Compilar y ejecutar» → el LED L parpadea, el monitor imprime y el
     indicador dice ×1.0 (o cerca);
   - una lección de la ESP32 en modo **Emulado**: compila y arranca QEMU.
4. `make check` y `make build`.
5. `make runner-test RUNNER_DOCKER_TESTS=1`.
6. Asistente: `make assistant-models` (bajar los modelos, una vez), luego `make web-ai` y una
   pregunta en el panel. Anota el tiempo hasta los enlaces, hasta la primera palabra y total, y lo
   que dice `curl -s localhost:8000/api/assistant/health`.
7. Con GPU: `make web-ai LLM_BACKEND=<modo>`; dentro del contenedor, `ollama ps` debe decir `100% GPU`.
   Repite el punto 6.

Problemas conocidos que vale la pena probar:

- **WSL2:** un repo en `/mnt/c` es lento y rompe permisos (`make doctor` lo avisa).
- **Docker Desktop:** el socket `/var/run/docker.sock` debe estar habilitado (el runner lanza sus
  contenedores ahí).
- **Fin de línea:** `.gitattributes` fuerza LF en scripts; si un script falla con `\r`, el clon se
  hizo con otra configuración de git: `git config core.autocrlf false` y vuelve a clonar.
- **NVIDIA + systemd:** tras `systemctl daemon-reload` los contenedores pueden perder la GPU (ver
  `docs/asistente.md`).

## Imágenes multi-arquitectura

`linux/amd64` es la referencia.

**Pendiente:** construir las imágenes del proyecto para `linux/arm64` con `docker buildx` y QEMU
binfmt y anotar aquí el resultado por imagen. No se hizo en la Etapa 11.
