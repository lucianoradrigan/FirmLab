# FirmLab

[![CI](https://github.com/lucianoradrigan/FirmLab/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/lucianoradrigan/FirmLab/actions/workflows/ci.yml)

**Learn firmware by doing — from blinking an LED to multi-board systems.**

Open-source embedded systems lab: guided labs on five boards with in-browser simulation and real emulation, multi-board and IoT projects, a sensor and IoT code library, interactive datasheets with 3D boards, KiCad tools, the course handbooks and a local AI tutor that guides without giving away the answer. Self-hosted, offline-first, classroom-ready. English and Spanish.

*Aprende firmware haciendo: desde encender un LED hasta sistemas de varias placas.* Plataforma web open source para las asignaturas de **programación de microcontroladores** y **diseño de PCB**. Corre en tu computador o en el servidor del curso, funciona sin Internet y está en inglés y español.

[![FirmLab en dos minutos: los labs de Universidad](docs/media/videos/v1-clip.webp)](https://youtu.be/4A8XWqyfLZo)

**Instalar:** [en 3 pasos](#instalar-en-3-pasos) · [descargar el ZIP](https://github.com/lucianoradrigan/FirmLab/archive/refs/heads/main.zip) · [GPU para el tutor (opcional)](#gpu-para-el-tutor-opcional) · [para desarrollar](#desde-el-código-desarrollo-o-servidor) · ***[install in 3 steps (English)](#install-in-3-steps)***

**Cómo se usa:** la [guía de uso en PDF](docs/guia-de-uso.pdf) recorre toda la plataforma, con capturas y dos ejemplos completos.

**Mira qué hace, en seis videos cortos** *(what it does, in six short videos)*. Están en YouTube, narrados en inglés y con subtítulos en inglés y español. Las copias locales, con sus subtítulos `.vtt`, están en [docs/media/videos](docs/media/videos) y se ven en la portada de la plataforma sin Internet.

<table>
<tr><td align="center" valign="top" width="33%"><a href="https://youtu.be/4A8XWqyfLZo"><img src="docs/media/videos/v1-overview.webp" width="260" alt="1. Vista general"></a><br><b><a href="https://youtu.be/4A8XWqyfLZo">1. Vista general</a></b><br><sub>Labs guiados en ESP32‑S3, STM32, Arduino y Raspberry Pi, un motor con PID, KiCad y potencia.<br>2:17 · <a href="https://youtu.be/4A8XWqyfLZo">YouTube</a> · <a href="docs/media/videos/v1-overview.mp4">MP4</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://youtu.be/kYAytp7u3a4"><img src="docs/media/videos/v2-drivers-and-debugging.webp" width="260" alt="2. Drivers y depuración"></a><br><b><a href="https://youtu.be/kYAytp7u3a4">2. Drivers y depuración</a></b><br><sub>Un driver I²C corre en QEMU, falla por una espera de 2 ms y FirmLab explica por qué.<br>2:27 · <a href="https://youtu.be/kYAytp7u3a4">YouTube</a> · <a href="docs/media/videos/v2-drivers-and-debugging.mp4">MP4</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://youtu.be/IbUZaUjzSvo"><img src="docs/media/videos/v3-multi-board-systems.webp" width="260" alt="3. Sistemas de varias placas"></a><br><b><a href="https://youtu.be/IbUZaUjzSvo">3. Sistemas de varias placas</a></b><br><sub>ESP32‑S3 y Raspberry Pi 5 en un proyecto: cableado, esquemático, 3D y red MQTT.<br>1:47 · <a href="https://youtu.be/IbUZaUjzSvo">YouTube</a> · <a href="docs/media/videos/v3-multi-board-systems.mp4">MP4</a></sub></td></tr>
<tr><td align="center" valign="top" width="33%"><a href="https://youtu.be/Fk1KkXbeqOg"><img src="docs/media/videos/v4-stm32-renode-and-pi.webp" width="260" alt="4. STM32 y Raspberry Pi"></a><br><b><a href="https://youtu.be/Fk1KkXbeqOg">4. STM32 y Raspberry Pi</a></b><br><sub>STM32 HAL en Renode y Python en el navegador, sin tener la placa.<br>1:42 · <a href="https://youtu.be/Fk1KkXbeqOg">YouTube</a> · <a href="docs/media/videos/v4-stm32-renode-and-pi.mp4">MP4</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://youtu.be/RFNqUp7N4Z4"><img src="docs/media/videos/v5-pcb-design.webp" width="260" alt="5. Diseño de PCB"></a><br><b><a href="https://youtu.be/RFNqUp7N4Z4">5. Diseño de PCB</a></b><br><sub>Tutorial de KiCad 10, fallas por encontrar, ERC/DRC explicado y la placa en 3D.<br>1:30 · <a href="https://youtu.be/RFNqUp7N4Z4">YouTube</a> · <a href="docs/media/videos/v5-pcb-design.mp4">MP4</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://youtu.be/IUNs6exwZZM"><img src="docs/media/videos/v6-code-and-ai-tutor.webp" width="260" alt="6. Del cableado al código, y el tutor"></a><br><b><a href="https://youtu.be/IUNs6exwZZM">6. Del cableado al código, y el tutor</a></b><br><sub>El programa sale del cableado, se compila y se simula; el tutor de IA local da pistas.<br>1:43 · <a href="https://youtu.be/IUNs6exwZZM">YouTube</a> · <a href="docs/media/videos/v6-code-and-ai-tutor.mp4">MP4</a></sub></td></tr>
</table>

**Using FirmLab in your work?** Please [cite its authors](#authors-and-how-to-cite).

> Antes se llamaba **Embedded IA**. Lo guardado con el nombre anterior (el avance en el navegador, los archivos de avance, las instalaciones y las variables `EMBEDDED_IA_*`) sigue funcionando.

Basada en [ESP32 Labs](https://github.com/agharsallah/esp-labs-web) de Abderrehmen Gharsallah (MIT): la web parte de [esp-labs-web @ `8661f1b`](https://github.com/agharsallah/esp-labs-web/tree/8661f1b2d493423913e2571a4cc76fa282cf8c65) y el firmware de [esp-labs](https://github.com/agharsallah/esp-labs) (copia en `upstream/esp-labs/`); la licencia completa está en `THIRD_PARTY_NOTICES.md`. El nombre y la descripción están en un solo lugar: `apps/web/src/config/brand.ts` (y `brand.*` en `apps/web/src/locales/*/common.json`).

**Estado:** la versión al día está en [CHANGELOG.es.md](CHANGELOG.es.md) y en «Acerca de» dentro de la plataforma. Resumen de lo hecho, lo que falta comprobar y las decisiones pendientes: [docs/avance.md](docs/avance.md). Cómo está armado: [docs/arquitectura.md](docs/arquitectura.md).

## Funcionalidades

### Dos secciones: Universidad y Colegio

- **Universidad:** todo lo que sigue en esta lista, para las asignaturas universitarias.
- **Colegio** (`#/colegio`, 14 a 18 años): solo el Arduino Uno simulado y el lenguaje Arduino. Un **banco 3D** con el Uno y una protoboard a escala real (o en 2D): pones las piezas, conectas los cables y pruebas; los LEDs brillan, el servo gira y los avisos explican qué pasaría en la realidad. Diez proyectos con montaje guiado, «Siguiente paso» y pasos que se marcan solos, «Crea el tuyo», las piezas explicadas simple, un glosario y **Para docentes** (planificación de 45 y 90 minutos, rúbricas, errores frecuentes, lista de compras y el modo docente con las soluciones de los desafíos). Funciona sin Docker y sin Internet. Sin cuentas ni datos personales. PhD Radrigan con reglas de Colegio ([docs/colegio.md](docs/colegio.md), [docs/docentes.md](docs/docentes.md)).
- La **portada** (`#/`) explica qué es FirmLab y lleva a cada sección; la elección se guarda. Un curso puede fijar la sección (`FIRMLAB_SECCION=colegio` o `firmlab start --seccion colegio`) y ocultar «Ármalo por mí» (`FIRMLAB_ARMALO=no`).

### Placas

- **Cinco placas:** ESP32‑S3 DevKitC‑1, NUCLEO‑G474RE, Arduino Uno R3, Raspberry Pi 5 y Raspberry Pi Zero 2 W; y el módulo ESP32‑S3‑WROOM‑1 suelto, con su circuito mínimo. Una placa activa para toda la app, elegida en la barra superior.
- **Galería con 3D:** cada placa con su modelo 3D, pines con su función y documentos oficiales.
- **Alta de placas sin código** desde `#/boards/new` con el [kit de placa](docs/board-kit.md): formato, validación y asistente.

### Laboratorios

- **Entrada de Labs:** qué hay por placa (labs, cuántos están escritos paso a paso, dónde se simula), dónde quedaste, los sensores del catálogo y los protocolos de comunicación.
- **Guiados:** 116 labs; 77 escritos paso a paso, con qué vas a lograr, qué hacer, qué deberías ver, cómo se comprueba, pistas una a una de PhD Radrigan y por qué funciona. En el Uno y en la Pi, la salida del emulador marca el paso sola.
- **Temas:** GPIO, PWM, ADC, UART, timers, FreeRTOS, Wi‑Fi, BLE, pantallas, RFID, sonido, STM32 con HAL, Raspberry Pi, **Sensores** (escaneo I²C, BME688, BMI270, BMM350, chip select por expansor, microSD) e **IoT** (Wi‑Fi que se reconecta, MQTT, protobuf contra JSON, UDP contra TCP, configuración por BLE, cambio en caliente, deep sleep, red de sensores).
- **Labs‑proyecto (Etapa 23):** seis objetos reconocibles en el Uno, con sus piezas vivas en el emulador: barrera de estacionamiento, radar de barrido (con vista de radar), lámpara de ambiente, cerradura con clave, seguidor de luz y alarma de puerta (con aviso por la red). El mismo `main.cpp` compila para Arduino‑ESP32 (DevKitC‑1 e IM‑V2) y STM32duino.
- **Piezas:** ficha por pieza (`#/parts/<id>`) con qué es, cómo conectarla a cada placa (con el divisor cuando hace falta), código en cada framework, datos con citas y «Pruébalo» en el emulador del Uno. Servo, HC‑SR04, teclado 4×4, tira WS2812B, motor CC con su driver, LDR, zumbadores activo y pasivo, y relé.
- **Editor de código** con el código de cada lab y el de los bloques.

### Simulación y emulación

- **En el navegador:**
  - Arduino Uno con avr8js (GPIO, UART, timers y PWM, ADC, I²C).
  - Raspberry Pi con Python real en Pyodide (gpiozero simulado, `smbus2`, `spidev` y `paho.mqtt`).
  - Los drivers de sensores de la ESP32‑S3 compilados a **WebAssembly**, contra los modelos de los sensores (labs SEN‑01…05).
  - Simuladores visuales de los labs de la ESP32.
- **Emulación real** en el runner: el código del alumno se compila y corre en QEMU (ESP32‑S3, con GPIO, LEDC y RMT) o en Renode (STM32G474), cada trabajo en un contenedor desechable. **I²C y SPI emulados** en los dos: los sensores (BME688, BMI270, BMM350…) responden con sus modelos, con NACK y tiempos reales, y la pantalla ST7789, el lector RC522 (tarjetas virtuales) y el ADC MCP3008 funcionan en QEMU y en Renode.
- **Sensores simulados** (BME280, BME688, BMI270, BMM350, MPU‑6050, FXL6408…) con deslizadores para cambiar su valor. La matriz por placa y pieza está en [docs/emulacion.md](docs/emulacion.md).
- **Modelos de sensor:** en vez del deslizador, los datos pueden salir de un modelo: una captura repetida, ruido y deriva medidos, la respuesta a un evento o una tabla. Cada modelo trae una ficha con su origen y su veredicto. En `#/sensors/<sensor>` hay un asistente que arma un modelo propio desde un CSV, lo valida con una parte de la captura y lo exporta en el formato del banco de pruebas ([docs/modelos-de-sensor.md](docs/modelos-de-sensor.md)).

### Proyectos

- **Varias placas:** piezas de un catálogo de 25 (`packs/components`, con la pantalla ST7789, el RC522 y el MCP3008) con citas de sus hojas de datos, enlaces entre placas, comprobación del cableado (pin que no sirve, pin repetido, direcciones I²C que chocan, 5 V hacia 3,3 V con el divisor que falta, servo o motor alimentado desde un pin, corriente de una tira), el código de pines de cada placa, un diagrama SVG y exportar o importar `.firmlab.json`. El mismo netlist da el **esquemático** (exportable a KiCad) y **«Así se verá armado»**, el montaje en el banco 3D.
- **Red IoT:** nodos (sensor, gateway, broker) y enlaces MQTT, UDP, TCP, BLE o ESP‑NOW (canal, MAC ficticia, 250 bytes, difusión) con su tópico, QoS, retain, puerto o UUID. La red se comprueba antes de correr y se simula en el navegador con pérdida, latencia y caídas, registro de mensajes y gráfico de telemetría. La guía «Red de sensores» arma una lista. Mosquitto en Docker para las placas reales ([docs/iot.md](docs/iot.md)).

### Bloques y protocolos

- **Biblioteca de bloques** (`packs/blocks`): 21 piezas de código chicas y comentadas. Drivers de BME688, BMI270, BMM350 y FXL6408, microSD, NVS, Wi‑Fi, MQTT, UDP, TCP, BLE, telemetría en protobuf y deep sleep para la ESP32‑S3, y sus contrapartes en Python para la Pi ([docs/bloques.md](docs/bloques.md)).
- **Protocolos de comunicación:** una ficha por protocolo (I²C, SPI, Wi‑Fi, BLE, UDP, TCP, MQTT, protobuf, JSON y CSV), con sus datos y la norma de donde salen, lo que hay que entender, los errores típicos, y los labs y bloques que lo usan ([docs/protocolos.md](docs/protocolos.md)).

### Hoja de datos

- El chip de la placa activa (ESP32‑S3, ATmega328P, STM32G474, BCM2712 con el RP1, RP3A0), igual de completo en los cinco. Un descenso 3D desde la placa hasta el encapsulado y el die, pines, cómo arranca, bloques con su escena de bus, memoria, relojes y energía. Cada dato va citado de su documento oficial o marcado «sin documentación pública».

### Teoría y diseño de PCB

- **Teoría:** los handbooks de firmware (v9) y de PCB (v12), en la web y como libro PDF, enlazados con los labs.
- **Diseño de PCB:** ruta de seis estaciones, tutoriales de KiCad con pasos y videos, calculadoras, referencia, revisión ERC/DRC con KiCad 10 real y búsqueda de piezas hasta tenerlas en KiCad.

### PhD Radrigan, el tutor

- LLM local en Ollama, sin Internet. Responde con citas de los handbooks y del código, guía sin dar la solución, y ve la placa, el lab, el paso y el proyecto abiertos. Avatar animado en ocho estados. CPU o GPU (NVIDIA, AMD, Vulkan) ([docs/asistente.md](docs/asistente.md)).

### Para el curso

- **Tu avance** vive en el navegador y se puede descargar y cargar como archivo.
- **Servidor del curso:** Caddy con TLS, login institucional opcional, presets de capacidad medida, fila del tutor y respaldos ([docs/despliegue.md](docs/despliegue.md), [docs/servidor.md](docs/servidor.md), [guía para docentes](docs/docentes.md)).
- **Modo claro y oscuro**, accesible, sin scroll horizontal en el teléfono y respeta «reducir movimiento».

## Cómo instalarla

### Instalar en 3 pasos

Sirve para Linux, macOS y Windows (con WSL2). Necesitas Internet la primera vez y unos 25 GB de disco.

**1. Prepara tu equipo** (una sola vez):

- **Windows:**
  1. En PowerShell **como administrador**: `wsl --install`. Reinicia, abre **Ubuntu** desde el menú Inicio y crea tu usuario.
  2. Instala [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/), ábrelo y activa Ubuntu en **Settings → Resources → WSL integration**.
  3. En la ventana de **Ubuntu**: `sudo apt update && sudo apt install -y make curl unzip`. Los pasos 2 y 3 también van en esa ventana.
- **macOS:** instala [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) y ábrelo. En la Terminal: `xcode-select --install` (trae `make`).
- **Linux (Ubuntu o Debian):** instala [Docker Engine](https://docs.docker.com/engine/install/) con el plugin `compose`. Después: `sudo apt install -y make curl unzip` y `sudo usermod -aG docker $USER`; cierra la sesión y vuelve a entrar.

**2. Descarga e instala.** En la terminal:

```sh
curl -L -o firmlab.zip https://github.com/lucianoradrigan/FirmLab/archive/refs/heads/main.zip
unzip firmlab.zip
cd FirmLab-main
sh install.sh
```

También puedes [descargar el ZIP](https://github.com/lucianoradrigan/FirmLab/archive/refs/heads/main.zip) con el navegador.

**3. Úsala.** Al terminar se abre en **http://localhost:5180**. La primera vez puede tardar más de media hora.

- **Abrirla otro día:** `sh install.sh` en la misma carpeta, con Docker abierto. Tarda unos segundos y no necesita Internet.
- **Apagarla:** `make stop`.
- **Con PhD Radrigan, el tutor:** `make web-ai`. La primera vez baja unos 7 GB más.
- **¿Algo falla?** `make doctor` dice qué falta en tu equipo.

Está probado en Linux. En macOS y Windows aún no lo recorrimos en un equipo real: si algo no calza,
[avísanos](https://github.com/lucianoradrigan/FirmLab/issues).

### Install in 3 steps

For Linux, macOS and Windows (with WSL2). It needs Internet the first time and about 25 GB of disk.

**1. Get your computer ready** (only once):

- **Windows:**
  1. In PowerShell **as administrator**: `wsl --install`. Restart, open **Ubuntu** from the Start menu and create your user.
  2. Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/), open it and turn Ubuntu on in **Settings → Resources → WSL integration**.
  3. In the **Ubuntu** window: `sudo apt update && sudo apt install -y make curl unzip`. Steps 2 and 3 also go in that window.
- **macOS:** install [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) and open it. In Terminal: `xcode-select --install` (it brings `make`).
- **Linux (Ubuntu or Debian):** install [Docker Engine](https://docs.docker.com/engine/install/) with the `compose` plugin. Then: `sudo apt install -y make curl unzip` and `sudo usermod -aG docker $USER`; log out and back in.

**2. Download and install.** In the terminal:

```sh
curl -L -o firmlab.zip https://github.com/lucianoradrigan/FirmLab/archive/refs/heads/main.zip
unzip firmlab.zip
cd FirmLab-main
sh install.sh
```

You can also [download the ZIP](https://github.com/lucianoradrigan/FirmLab/archive/refs/heads/main.zip) with the browser.

**3. Use it.** When it finishes, it opens at **http://localhost:5180**. The first time can take over half an hour.

- **Open it another day:** `sh install.sh` in the same folder, with Docker open. It takes seconds and needs no Internet.
- **Turn it off:** `make stop`.
- **With PhD Radrigan, the tutor:** `make web-ai`. The first time it downloads about 7 GB more.
- **Something fails?** `make doctor` says what your computer is missing.

Tested on Linux. macOS and Windows are not yet tested on a real computer: if something doesn't fit,
[tell us](https://github.com/lucianoradrigan/FirmLab/issues).

### Con el archivo de una versión (doble clic)

Si tu docente te dio un archivo `firmlab-<versión>….tar.gz`, trae la plataforma y un lanzador para cada sistema
(`bin/`): se abre con doble clic, y con **Lite** ni siquiera necesitas Docker. Todavía no hay versiones publicadas
para descargar; se arma desde el código con `make build && make release VERSION=x.y.z` (queda en
`dist/release/`). Para Colegio basta **Lite**.

### Qué perfil elegir

| Perfil | Qué trae | Qué necesita | Archivo |
|---|---|---|---|
| **Lite** | La guía, Colegio completo, las simulaciones y el emulador del Arduino Uno en el navegador, la teoría y los tutoriales de PCB | Solo un navegador. **Sin Docker**, sin Internet. Unos 125 MB | `firmlab-<versión>-lite.tar.gz` |
| **Standard** | Lo de Lite, más compilar y emular tu código (ESP32‑S3 en QEMU, STM32 en Renode) | Docker. Unos 10 GB | `firmlab-<versión>.tar.gz` |
| **Full** | Lo de Standard, más PhD Radrigan, el tutor, en tu equipo | Docker. Unos 17 GB; con 16 GB de memoria o una GPU responde rápido | `firmlab-<versión>.tar.gz` |

El instalador revisa tu equipo y elige solo: con Docker instala Full; sin Docker, Lite. Con Lite
puedes usar el servidor del curso para lo pesado (**Ajustes → Servidor del curso**).

### Windows

1. Para Standard o Full, instala antes [Docker Desktop](https://docs.docker.com/get-docker/) con WSL2. Para Lite no hace falta.
2. Descomprime el archivo en una carpeta tuya (clic derecho → **Extraer todo**). Los `.tar.gz` se abren con el Explorador de Windows 11, o con 7‑Zip.
3. Abre la carpeta y haz doble clic en **`start.bat`**. Si Windows avisa que el archivo viene de Internet: **Más información → Ejecutar de todas formas**.
4. La primera vez revisa tu equipo, instala el perfil y abre la plataforma en el navegador. Para elegir otro perfil, en PowerShell dentro de la carpeta: `powershell -ExecutionPolicy Bypass -File install.ps1 lite` (o `standard`, `full`).

### macOS

1. Para Standard o Full, instala antes [Docker Desktop](https://docs.docker.com/get-docker/). Para Lite no hace falta.
2. Doble clic en el archivo para descomprimirlo, y mueve la carpeta a un lugar tuyo, por ejemplo `Documentos`.
3. Abre la carpeta y haz **clic derecho → Abrir** sobre **`FirmLab.command`** (la primera vez macOS lo pide así, porque no viene de la App Store). Se abre una ventana de Terminal.
4. La primera vez revisa tu equipo, instala el perfil y abre la plataforma. Para elegir otro perfil, en esa Terminal: `sh install.sh lite` (o `standard`, `full`).

### Linux

1. Para Standard o Full, instala antes Docker con el plugin `compose` ([Docker Engine](https://docs.docker.com/engine/install/)) y agrega tu usuario al grupo `docker`. Para Lite no hace falta.
2. En una terminal, en la carpeta donde está el archivo:
   ```sh
   tar -xzf firmlab-<versión>-lite.tar.gz
   cd firmlab-<versión>-lite
   sh install.sh
   ```
   Con el archivo completo es igual, sin el `-lite`. Para elegir el perfil: `sh install.sh lite` (o `standard`, `full`).
3. La primera vez revisa tu equipo, instala el perfil y abre la plataforma en el navegador. Si no se abre sola, escribe la dirección que muestra la terminal.

### GPU para el tutor (opcional)

Todo funciona sin GPU. Con una, PhD Radrigan (perfil **Full**) responde en unos segundos en vez de
cerca de un minuto. El modelo ocupa unos 7 GB de memoria de video. Lite y Standard no la usan.

| Tu equipo | Qué instalar antes | Cómo se activa |
|---|---|---|
| **Windows**, NVIDIA | El [driver de NVIDIA](https://www.nvidia.com/drivers) para Windows y Docker Desktop con WSL2. Dentro de WSL no se instala ningún driver | Se detecta solo |
| **Linux**, NVIDIA | El driver de NVIDIA y `nvidia-container-toolkit` (abajo) | Se detecta solo |
| **macOS**, Apple Silicon | [Ollama](https://ollama.com/download) para macOS: Docker no llega a la GPU del Mac | [Desde el código](#desde-el-código-desarrollo-o-servidor), con `LLM_BACKEND=native` |
| **Windows**, AMD o Intel | [Ollama](https://ollama.com/download) para Windows | [Desde el código](#desde-el-código-desarrollo-o-servidor), en WSL2, con `LLM_BACKEND=native` |
| **Linux**, AMD o Intel | ROCm (AMD), o solo los drivers del sistema | [Desde el código](#desde-el-código-desarrollo-o-servidor), con `LLM_BACKEND=amd` o `vulkan` |

**Linux con NVIDIA** (Ubuntu o Debian; para otras distribuciones, la [guía de NVIDIA](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)). El último paso reinicia Docker y detiene todos los contenedores del equipo:

```sh
curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey \
  | sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
curl -fsSL https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list \
  | sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' \
  | sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list
sudo apt-get update && sudo apt-get install -y nvidia-container-toolkit
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
```

**macOS, o Windows con AMD o Intel:** con Ollama abierto, baja los dos modelos y arranca FirmLab desde el código:

```sh
ollama pull qwen3.5:9b
ollama pull qwen3-embedding:0.6b
make web-ai LLM_BACKEND=native
```

**Comprobar:**
- **NVIDIA:** `docker run --rm --gpus all ubuntu nvidia-smi` debe mostrar tu tarjeta.
- **Todos:** después de una pregunta, el panel del tutor dice si el modelo corre en GPU o CPU.
- **Si ya tenías Full instalado**, repite `bin/firmlab-<sistema>-<procesador> install --profile full` para que detecte la GPU.

En Ubuntu 26.04 con una NVIDIA RTX 5060 Ti está probado que Docker llega a la GPU. Los demás casos aún no los recorrimos en un
equipo real. Más detalle en [docs/asistente.md](docs/asistente.md) y [docs/portabilidad.md](docs/portabilidad.md).

### Abrir, cerrar y actualizar

- **Abrir:** el mismo doble clic (o `sh install.sh`). La plataforma queda en **http://127.0.0.1:5180** (o el puerto libre siguiente, siempre el mismo en tu equipo). La ventana del lanzador debe quedar abierta.
- **Cerrar:** cierra esa ventana o presiona **Ctrl+C**. Con Standard o Full, también `bin/firmlab-<sistema>-<procesador> stop` (por ejemplo `bin/firmlab-linux-amd64 stop`; en Windows `bin\firmlab-windows-amd64.exe stop`).
- **¿Qué está corriendo?** `bin/firmlab-<sistema>-<procesador> status`.
- **Actualizar:** descomprime la versión nueva **sobre la misma carpeta** y ejecuta `bin/firmlab-<sistema>-<procesador> update`. Tu avance, tus placas y los modelos del tutor se mantienen.
- **Tu avance vive en el navegador:** usa siempre el mismo navegador y la misma dirección, y descárgalo en **Ajustes → Descargar mi avance** antes de cambiar de equipo.

### Si algo falla

- **«Missing bin\firmlab-…» en Windows:** descargaste el código y no el archivo de la versión; el lanzador viene solo en el archivo. Con el código, sigue [los 3 pasos](#instalar-en-3-pasos), dentro de Ubuntu (WSL2).
- **«El runner no está corriendo» o «PhD Radrigan no está disponible»:** tu perfil no lo trae. Instala Standard o Full, o usa el servidor del curso.
- **El puerto 5180 está ocupado:** el lanzador toma el siguiente libre y muestra la dirección.
- **`bin/firmlab-<sistema>-<procesador> doctor`** dice qué tiene tu equipo y qué perfil le conviene.
- Más detalle en [docs/instalar-alumnos.md](docs/instalar-alumnos.md) · [in English](docs/install-students.md). Para el servidor del curso: [docs/despliegue.md](docs/despliegue.md).

Los pasos de Linux están probados en Ubuntu 24.04 con Lite. Los de Windows y macOS siguen los
mismos scripts, pero aún no los recorrimos en un equipo real: **si algo no calza, avísanos** en
[los issues](https://github.com/lucianoradrigan/FirmLab/issues).

### With a release archive (double click)

No version is published for download yet. This way installs from an archive with the platform and a launcher for each system (`bin/`): your
teacher gives it to you, or you build it with `make build && make release VERSION=x.y.z`. **Lite**
(`firmlab-<version>-lite.tar.gz`, no Docker, offline, about 125 MB) is all School needs; Standard
adds compiling and emulating (Docker, about 10 GB) and Full adds the tutor (Docker, about 17 GB).

- **Windows:** extract the archive, double-click **`start.bat`** (Docker Desktop with WSL2 first, for Standard or Full).
- **macOS:** extract it, then right-click **`FirmLab.command`** → Open (Docker Desktop first, for Standard or Full).
- **Linux:** `tar -xzf firmlab-<version>-lite.tar.gz && cd firmlab-<version>-lite && sh install.sh`.
- **GPU for the tutor (optional, Full only):** it answers in seconds instead of about a minute. NVIDIA is
  detected by itself, on Windows with the NVIDIA driver and Docker Desktop on WSL2, and on Linux with the driver and
  [nvidia-container-toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html).
  On macOS (Apple Silicon), install [Ollama](https://ollama.com/download), pull `qwen3.5:9b` and
  `qwen3-embedding:0.6b`, and run `make web-ai LLM_BACKEND=native` from the source code.

The first run checks your computer, installs the profile and opens **http://127.0.0.1:5180**. Keep
the launcher window open; close it or press Ctrl+C to stop. To update, extract the new version over
the same folder and run `bin/firmlab-<os>-<arch> update`. From the source code (Linux, macOS or WSL2, with Docker
and `make`), `sh install.sh` installs, starts and opens it; `make stop` turns it off. Full guide:
[docs/install-students.md](docs/install-students.md). The Linux steps are tested on Ubuntu 24.04
with Lite; Windows and macOS are not yet tested on a real computer: **if something doesn't fit, tell
us** in [the issues](https://github.com/lucianoradrigan/FirmLab/issues).

### Desde el código (desarrollo o servidor)

Requisitos:
- Linux x86_64 (verificado), o Windows con WSL2, macOS o Linux arm64 (sin verificar: [portabilidad](docs/portabilidad.md)).
- Docker con el plugin `compose`, `make` y `git`.
- Unos 25 GB de disco: las dependencias (`.cache/`) y las imágenes de Docker.

```sh
git clone https://github.com/lucianoradrigan/FirmLab.git
cd FirmLab
sh install.sh         # instala lo que falta, enciende FirmLab y lo abre en http://localhost:5180
```

La primera vez necesita Internet, unos 25 GB de disco y puede tardar más de media hora. Después, el mismo
`sh install.sh` (o `make start`) solo lo enciende y lo abre. Sirve igual con el ZIP de GitHub.

- Para apagarla: `make stop`.
- Qué tiene tu equipo y qué falta: `make doctor`.
- Para desarrollar, con los registros en la terminal: `make web` en vez de `make start`.
- Si el puerto 5180 está ocupado: `WEB_PORT=5181 sh install.sh`.
- Con el tutor: `make web-ai`. La primera vez baja los modelos y arma el índice.

Después de instalar, todo funciona **sin Internet**. Cambios por versión: [CHANGELOG.md](CHANGELOG.md) · [CHANGELOG.es.md](CHANGELOG.es.md).

## Comandos

| Comando | Qué hace |
|---|---|
| `make doctor` | qué tiene este equipo, qué va a funcionar y qué falta, y el `LLM_BACKEND` que usará el asistente |
| `make check` | typecheck + lint + tests de la web |
| `make build` | build estático de la web en `apps/web/dist` |
| `make fw LAB=02-led` | compila un lab de `upstream/esp-labs` |
| `make host-tests` | tests C++ de los labs, sin placa |
| `make spike-qemu LAB=02-led` | ejecuta un lab compilado en QEMU ESP32‑S3 |
| `make spike-renode` | ejecuta el firmware de prueba del STM32G474 en Renode |
| `make runner` | solo el runner (compila el código del alumno y lo emula en QEMU/Renode) en 127.0.0.1:8001; `make web` también lo levanta |
| `make runner-test` | tests del runner; con `RUNNER_DOCKER_TESTS=1` compila y emula de verdad |
| `make stm32 LAB=ST-26` | compila un lab ST‑2x del handbook con la HAL de ST para la NUCLEO‑G474RE |
| `make uno LAB=UNO-01` / `make uno-fixtures` | compila un lab del Arduino Uno / regenera los `.hex` con que se prueba el emulador del navegador |
| `make web-ai` | como `make web`, más el asistente del curso (LLM local en Ollama, sin Internet) ([guía](docs/asistente.md)); en GPU con `LLM_BACKEND=nvidia\|amd\|vulkan\|native` (se detecta solo) |
| `make assistant-models` / `make assistant-index` | baja los modelos del asistente (una vez) / arma su índice sobre los handbooks y el código de los labs |
| `make assistant-eval` | 30 preguntas del curso respondidas con cita, en un contenedor sin Internet |
| `make assistant-eval-extended` | la evaluación ampliada de PhD Radrigan (132 casos; con `EVAL_ARGS="--set all"`, 263: curso, pedidos de código y de ejemplos, plataforma, fuera de tema, inyección de prompt, placas y preguntas sintéticas de los handbooks), con fugas de código, soluciones de lab, enlaces, rechazos y fuentes |
| `make release VERSION=x.y.z` | los archivos de una versión en `dist/release` (Lite y completo, con el lanzador para 6 sistemas); local, no publica nada |
| `make launcher-test` | tests del lanzador `firmlab` (Go) |
| `make deploy-doctor` | si el servidor alcanza para el preset elegido (`DEPLOY_PRESET`: small, medium, large) |
| `make deploy-config` / `make deploy-up` / `make deploy-check` | la guía en un servidor: Caddy con TLS, login institucional opcional y el asistente si se quiere ([guía](docs/despliegue.md)) |
| `make backup` / `make restore FILE=…` | respalda lo que vive solo en el servidor (configuración, certificados, índice del asistente) |
| `make theory` | regenera la teoría desde el LaTeX (pandoc y TeX Live en Docker) |
| `make theory-pdf` | compila el PDF público de los handbooks para la vista Libro del lector (`latexmk` en Docker, sin las figuras excluidas) |
| `make api` | solo el API (KiCad 10: ERC/DRC y búsqueda de piezas) en 127.0.0.1:8000 |
| `make api-test` | tests del API contra KiCad real |
| `make kicad-ref` | regenera los proyectos KiCad de referencia, sus vistas y los estados de los tutoriales |
| `make tutorial-videos` | arma los videos de los tutoriales de KiCad desde la salida real de `kicad-cli` (MP4, WebM y subtítulos en/es) ([guía](docs/kicad.md)) |
| `make blocks-build` / `make blocks-test` | compila los bloques en C para la ESP32‑S3 / corre sus pruebas (C en el computador y pytest) |
| `make uno-gold` | prueba de oro: los drivers de los bloques en el emulador del Uno contra los modelos de los sensores |
| `make mqtt-up` / `make mqtt-check` / `make mqtt-down` | un Mosquitto local para las placas reales ([guía](docs/iot.md)) |
| `make wasm-drivers` | recompila a WebAssembly los drivers de la ESP32 que corren en el navegador, con su manifiesto ([guía](docs/emulacion.md#los-drivers-de-la-esp32-en-el-navegador-etapa-175)) |

## Estructura

| Carpeta | Contenido |
|---|---|
| `apps/web/` | La guía web (React + Vite), copia de trabajo de esp-labs-web |
| `apps/api/` | API en Python (FastAPI) que corre KiCad 10: revisión ERC/DRC y búsqueda de piezas ([guía](docs/kicad.md)); también el asistente del curso ([guía](docs/asistente.md)) |
| `apps/runner/` | Runner (FastAPI): compila el código del alumno y lo emula, cada trabajo en un contenedor desechable ([guía](docs/emulacion.md)) |
| `upstream/` | Copias fijadas de los repos base ([`UPSTREAM.md`](upstream/UPSTREAM.md)) |
| `packages/pack-schema/` | Esquemas de los packs (zod) y su JSON Schema |
| `packages/sim-core/` | Contrato `SimAdapter`: simulación conductual y protocolo WebSocket hacia los emuladores |
| `packages/content-tools/` | Conversión de los handbooks LaTeX a la teoría de la web (`make theory`, [guía](docs/teoria.md)) |
| `packs/boards/`, `packs/mcus/` | Una placa o un microcontrolador por carpeta (`board.json`; `mcu.json` y `chip.json`); `packs/boards/_template` es el kit de ejemplo. Las placas agregadas desde la web viven en `.cache/boards/` |
| `packs/courses/` | Fuentes LaTeX de los handbooks de firmware (v9) y de PCB (v12), su teoría generada, `map.json` (teoría ↔ práctica) y los proyectos KiCad de referencia |
| `packs/components/` | Piezas curadas con los datos de su datasheet, para cuando KiCad no las trae (`component.json`) |
| `packs/blocks/` | La biblioteca de bloques de sensores e IoT: un componente ESP‑IDF o un módulo Python por carpeta, con su `block.json` ([guía](docs/bloques.md)) |
| `packs/protocols/` | Las fichas de los protocolos de comunicación que hablan los bloques (`protocol.json`, [guía](docs/protocolos.md)) |
| `packs/emulators/` | Emuladores: el parche `qemu-esp32s3-edu`, la plataforma Renode del STM32G474 y el puente de cada uno hacia la web |
| `packs/firmware/` | Proyectos de firmware propios: el proyecto tipo CubeMX de la NUCLEO‑G474RE donde entran los labs ST‑2x |
| `infra/` | `compose.yaml` e imágenes Docker fijadas |
| `tools/` | El lanzador `firmlab` (`tools/launcher`, Go), el release (`release.sh`), la prueba de carga (`loadtest`), el despliegue (`deploy`) y utilidades de verificación |
| `taller/` | Los talleres que alimentan la plataforma: modelos 3D con Blender (`taller/modelos`) y el banco de pruebas con hardware real (`taller/banco`) ([guía](taller/README.md)) |
| `docs/` | Informes técnicos y guías ([arquitectura](docs/arquitectura.md), [kit de placa](docs/board-kit.md), [cómo agregar una placa](docs/agregar-una-placa.md), [la teoría](docs/teoria.md), [KiCad](docs/kicad.md), [emulación](docs/emulacion.md), [asistente](docs/asistente.md), [despliegue](docs/despliegue.md), [servidor del curso](docs/servidor.md), [instalar para alumnos](docs/instalar-alumnos.md), [guía para docentes](docs/docentes.md), [bloques](docs/bloques.md), [proyectos IoT](docs/iot.md), [protocolos](docs/protocolos.md), [modelos de sensor](docs/modelos-de-sensor.md), [auditoría de los modelos 3D](docs/3d-board-audit.md), [avance del proyecto](docs/avance.md)) |
| `source/` | Insumos originales; no se versiona |

Más contexto: [`docs/arquitectura.md`](docs/arquitectura.md) (arquitectura y decisiones), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) (licencias).

## Authors and how to cite

FirmLab was created by the authors below. **If you use FirmLab in your work, please cite them.**

| Author | Affiliation | Contact |
|---|---|---|
| **Luciano Radrigan, PhD** | Electrical Engineering Department, Universidad de Concepcion, Chile | <lradrigan@udec.cl> · [LinkedIn](https://www.linkedin.com/in/lucianoradrigan) · [Google Scholar](https://scholar.google.com/citations?user=ynRKFTIAAAAJ&hl=es&oi=ao) |

```bibtex
@misc{firmlab2026,
  author = {Radrigan, Luciano},
  title  = {{FirmLab}: An Open-Source Lab for Embedded Firmware and {PCB} Design},
  year   = {2026},
  note   = {Version 0.28.4},
  url    = {https://github.com/lucianoradrigan/FirmLab}
}
```

## Licencia

MIT para el código y el contenido propios ([`LICENSE`](LICENSE)), incluidos los handbooks del curso. El avatar de PhD Radrigan, el tutor del curso, es una ilustración del autor del curso (pendiente su confirmación para publicarlo bajo MIT; ver [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)). El material de terceros conserva su licencia y se excluye si no es redistribuible.
