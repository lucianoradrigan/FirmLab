# Instalar FirmLab en tu computador

*English: [install-students.md](install-students.md).*

FirmLab funciona en Windows, macOS y Linux. Si tienes Docker, el instalador instala **todo, con
PhD Radrigan incluido** (Full), aunque tu equipo no tenga GPU: ahí el tutor responde más lento.
Sin Docker instala Lite. Para ver qué recomienda en tu equipo: `firmlab doctor`.

| Perfil | Qué trae | Qué necesita | Espacio |
|---|---|---|---|
| **Lite** | La guía, las lecciones, las simulaciones, el emulador de Arduino, la teoría y los tutoriales de PCB | Un navegador. Sin Docker, funciona sin Internet | unos 125 MB |
| **Standard** | Lo de Lite, más compilar tu código y emularlo (ESP32-S3, STM32) | Docker | unos 10 GB |
| **Full** | Lo de Standard, más PhD Radrigan, el tutor, en tu equipo | Docker. Con 16 GB de memoria o una GPU responde rápido; con menos, lento | unos 17 GB |

Con Lite o Standard también puedes usar el **servidor del curso** para lo que tu equipo no
alcance a hacer (compilar, emular o preguntarle a PhD Radrigan). Tu docente te da la dirección; la
escribes en **Ajustes → Servidor del curso**.

## Instalar en 3 pasos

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

## Instalar con el archivo de una versión

Si tu docente te dio un archivo `firmlab-<versión>….tar.gz`:

1. Descarga el archivo de la versión. Tu docente te dice dónde: `firmlab-<versión>-lite.tar.gz`
   para Lite, o `firmlab-<versión>.tar.gz` para Standard y Full. Descomprímelo en una carpeta
   tuya, por ejemplo `Documentos/firmlab`.
2. Ábrelo con doble clic:
   - **Windows:** `start.bat`.
   - **macOS:** `FirmLab.command`. La primera vez, clic derecho → Abrir, porque no viene de
     la App Store.
   - **Linux:** `sh install.sh` en una terminal dentro de la carpeta.
3. La primera vez revisa tu equipo, instala el perfil recomendado y abre la guía en el
   navegador. Para elegir otro perfil: `sh install.sh standard`, o en Windows
   `install.ps1 standard`.

Para Standard y Full, instala antes Docker ([Docker Desktop](https://docs.docker.com/get-docker/)
en Windows y macOS; en Windows con WSL2). La primera instalación descarga varios GB y tarda: déjala
terminar con el computador enchufado.

**Sin Internet:** tu docente puede darte un archivo `bundle` en un pendrive. Se instala con
`firmlab install --from firmlab-bundle.tar`.

## Cada día (con el archivo)

- **Abrir:** el mismo doble clic. La guía queda en `http://127.0.0.1:5180` (u otro puerto, si
  ese estaba ocupado); siempre es el mismo en tu equipo.
- **Cerrar:** cierra la ventana del lanzador o presiona Ctrl+C. Con Standard o Full también
  puedes usar `firmlab stop`.
- **¿Qué está corriendo?** `firmlab status`.

## Tu avance

Tu avance (lo que leíste, las casillas marcadas, tu código y tus ajustes) vive **en el
navegador**, no en la carpeta. Por eso:

- Usa siempre el mismo navegador y la misma dirección.
- Antes de borrar los datos del navegador, de cambiar de computador o de reinstalar, descárgalo
  en **Ajustes → Descargar mi avance**. Para recuperarlo: **Ajustes → Cargar el avance desde un
  archivo**.
- Un archivo de avance no cambia el servidor del curso ni nada fuera del avance.

## Actualizar

Descomprime la versión nueva **sobre la misma carpeta** y ejecuta `firmlab update`. Se
mantienen tu avance (la dirección no cambia), las placas que agregaste y los modelos de
PhD Radrigan.

## Desinstalar

`firmlab uninstall` borra lo que instaló: contenedores, imágenes y estado. Antes de borrar tus
placas o los modelos descargados te lo pregunta. Después puedes borrar la carpeta.

## Si algo falla

- **"El runner no está corriendo" o "PhD Radrigan no está disponible":** tu perfil no lo trae.
  Instala Standard o Full, o escribe la dirección del servidor del curso en Ajustes.
- **PhD Radrigan responde muy lento:** sin GPU, un equipo con 16 GB tarda alrededor de un minuto
  por respuesta. Usa el servidor del curso.
- **`firmlab doctor`** dice qué tiene tu equipo y qué falta.
