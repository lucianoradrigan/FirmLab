# Instalar Embedded IA en tu computador

*English: [install-students.md](install-students.md).*

Embedded IA funciona en Windows, macOS y Linux. Elige el perfil según lo que tengas y lo que
necesites. Si no sabes, el instalador lo recomienda (`embedded-ia doctor`).

| Perfil | Qué trae | Qué necesita | Espacio |
|---|---|---|---|
| **Lite** | La guía, las lecciones, las simulaciones, el emulador de Arduino, la teoría y los tutoriales de PCB | Un navegador. Sin Docker, funciona sin Internet | unos 125 MB |
| **Standard** | Lo de Lite, más compilar tu código y emularlo (ESP32-S3, STM32) | Docker | unos 10 GB |
| **Full** | Lo de Standard, más PhD Radrigan, el tutor, en tu equipo | Docker, y 16 GB de memoria o una GPU | unos 17 GB |

Con Lite o Standard también puedes usar el **servidor del curso** para lo que tu equipo no
alcance a hacer (compilar, emular o preguntarle a PhD Radrigan). Tu docente te da la dirección; la
escribes en **Ajustes → Servidor del curso**.

## Instalar

1. Descarga el archivo de la versión. Tu docente te dice dónde: `embedded-ia-<versión>-lite.tar.gz`
   para Lite, o `embedded-ia-<versión>.tar.gz` para Standard y Full. Descomprímelo en una carpeta
   tuya, por ejemplo `Documentos/embedded-ia`.
2. Ábrelo con doble clic:
   - **Windows:** `start.bat`.
   - **macOS:** `Embedded IA.command`. La primera vez, clic derecho → Abrir, porque no viene de
     la App Store.
   - **Linux:** `sh install.sh` en una terminal dentro de la carpeta.
3. La primera vez revisa tu equipo, instala el perfil recomendado y abre la guía en el
   navegador. Para elegir otro perfil: `sh install.sh standard`, o en Windows
   `install.ps1 standard`.

Para Standard y Full, instala antes Docker ([Docker Desktop](https://docs.docker.com/get-docker/)
en Windows y macOS; en Windows con WSL2). La primera instalación descarga varios GB y tarda: déjala
terminar con el computador enchufado.

**Sin Internet:** tu docente puede darte un archivo `bundle` en un pendrive. Se instala con
`embedded-ia install --from embedded-ia-bundle.tar`.

## Cada día

- **Abrir:** el mismo doble clic. La guía queda en `http://127.0.0.1:5180` (u otro puerto, si
  ese estaba ocupado); siempre es el mismo en tu equipo.
- **Cerrar:** cierra la ventana del lanzador o presiona Ctrl+C. Con Standard o Full también
  puedes usar `embedded-ia stop`.
- **¿Qué está corriendo?** `embedded-ia status`.

## Tu avance

Tu avance (lo que leíste, las casillas marcadas, tu código y tus ajustes) vive **en el
navegador**, no en la carpeta. Por eso:

- Usa siempre el mismo navegador y la misma dirección.
- Antes de borrar los datos del navegador, de cambiar de computador o de reinstalar, descárgalo
  en **Ajustes → Descargar mi avance**. Para recuperarlo: **Ajustes → Cargar el avance desde un
  archivo**.
- Un archivo de avance no cambia el servidor del curso ni nada fuera del avance.

## Actualizar

Descomprime la versión nueva **sobre la misma carpeta** y ejecuta `embedded-ia update`. Se
mantienen tu avance (la dirección no cambia), las placas que agregaste y los modelos de Dr.
Siete.

## Desinstalar

`embedded-ia uninstall` borra lo que instaló: contenedores, imágenes y estado. Antes de borrar tus
placas o los modelos descargados te lo pregunta. Después puedes borrar la carpeta.

## Si algo falla

- **"El runner no está corriendo" o "PhD Radrigan no está disponible":** tu perfil no lo trae.
  Instala Standard o Full, o escribe la dirección del servidor del curso en Ajustes.
- **PhD Radrigan responde muy lento:** sin GPU, un equipo con 16 GB tarda alrededor de un minuto
  por respuesta. Usa el servidor del curso.
- **`embedded-ia doctor`** dice qué tiene tu equipo y qué falta.
