# Los videos de demostración

Seis videos cortos de los labs de Universidad, que muestran la plataforma de verdad: un navegador
que la recorre como una persona, con el puntero visible, la página en inglés y una voz que narra (en
inglés). Están en `docs/media/videos/` y se ven en la portada (sección «Videos») y en el README.

| Video | Qué muestra |
| --- | --- |
| `v1-overview` | Vista general de los labs: guiados y proyectos, el catálogo, un lab (objetivo, cableado, pasos, el tutor) corriendo en el navegador, un motor con PID que se frena mientras corre (SYS-02), un paso de un tutorial de KiCad, los circuitos de potencia y los proyectos |
| `v2-drivers-and-debugging` | SEN-03: el driver del BMI270 en QEMU, el registro I²C, el NACK al quitar una espera, la explicación que da FirmLab, los tiempos ideales y el kit con su falla escondida |
| `v3-multi-board-systems` | ESP32‑S3 y Raspberry Pi 5 por MQTT: piezas conectadas por FirmLab, comprobaciones, esquemático, KiCad, 3D, incrementos, una placa corriendo con el control del tiempo, y la red de sensores con un enlace que pierde mensajes |
| `v4-stm32-renode-and-pi` | La NUCLEO‑G474RE en 3D, la página de la Raspberry Pi 5, ST-25 con STM32 HAL en Renode y RPI-BME en Python con Pyodide |
| `v5-pcb-design` | La placa de referencia en 3D, un paso de un tutorial de KiCad, el ejercicio del condensador, una falla, la calculadora de pistas y la revisión de KiCad (ERC y DRC) |
| `v6-code-and-ai-tutor` | Un proyecto en blanco: su código generado, compilado y simulado; y PhD Radrigan en modo Tutor y Directo, con respuestas reales del modelo (cambian en cada grabación: léelas antes de publicar) |

Por cada video hay:

- `<id>.mp4`: H.264 de 1920×1080 a 30 cuadros por segundo, con la voz (AAC mono);
- `<id>.en.vtt` y `<id>.es.vtt`: los subtítulos (la voz en inglés y su traducción);
- `<id>.webp`: la miniatura; y para V1, `v1-clip.webp`, el fragmento animado del README.

## La voz

[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (pesos y código con licencia Apache-2.0),
voz `af_heart`, en tu equipo y en la CPU: no se envía nada a internet. Corre en su propia imagen de
Docker (`voz/`), que `grabar.sh` construye la primera vez; los pesos (~330 MB) se descargan una vez a
`.cache/kokoro` (fuera de git). Cada línea dicha queda en `.cache/videos/voz/` y no se vuelve a
generar mientras no cambie el texto, la voz o la velocidad. espeak-ng (GPL) solo se usa dentro de
la imagen para pasar el texto a fonemas; no se distribuye con el repo.

## Regenerarlos

Hace falta Docker y la plataforma corriendo (`make up`). Después:

```sh
make videos                 # los cuatro
make videos VIDEOS="v2 v3"  # solo esos (sirve el prefijo)
```

`grabar.sh` comprueba que la plataforma responda, levanta la voz, graba con Playwright y Chromium en
la imagen `mcr.microsoft.com/playwright` y codifica con ffmpeg en `jrottenberg/ffmpeg`. No instala
nada en tu equipo salvo `tools/videos/node_modules` (solo `playwright-core`). Tarda unos dos minutos
por video. V2 y V4 compilan en el servidor (QEMU y Renode): necesitan la caché de PlatformIO.

**La GPU.** Con una tarjeta NVIDIA, `grabar.sh` se la presta al navegador: le pasa los dispositivos
`/dev/nvidia*` y las bibliotecas del driver del equipo (solo lectura; no hace falta
nvidia-container-toolkit), y el 3D se dibuja a 60 cuadros por segundo. Sin GPU (o con
`VIDEOS_GPU=0`), el 3D se dibuja en la CPU con SwiftShader y esas escenas salen entrecortadas (unos
10 cuadros por segundo): sirve para probar un guion, no para publicar.

Variables útiles:

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `VIDEOS_URL` | La plataforma que se graba | `http://127.0.0.1:5180` |
| `VIDEOS_CRF` | Calidad de H.264: más alto, más liviano | `33` |
| `VIDEOS_GPU=0` | Graba sin la GPU aunque haya una | con GPU si hay NVIDIA |
| `VIDEOS_CPUS` | Núcleos para el navegador | `4` |
| `VIDEOS_VOZ` | Otra voz de Kokoro (por ejemplo `am_michael`, `bf_emma`) | `af_heart` |
| `VIDEOS_VOZ_VELOCIDAD` | Velocidad de la voz | `1.0` |
| `VIDEOS_VOZ_MODELOS` | Dónde quedan los pesos de Kokoro | `.cache/kokoro` |
| `VIDEOS_DEBUG=1` | Guarda capturas de cada paso en `.cache/videos/<id>/` | apagado |

Si un guion falla, queda una captura en `.cache/videos/<id>-error.png` y la línea del guion que
falló. Los cuadros crudos quedan en `.cache/videos/` (fuera de git).

Se graba con un perfil limpio (sin datos de nadie), en tema claro y en inglés, en el Chromium completo
(no el «headless shell»): la página mide 1280×720 y el navegador la dibuja a 1,5× (1920×1080), así el
diseño es el de una pantalla común y el texto sale nítido. La escala se fuerza al lanzar el navegador
(`--force-device-scale-factor`): con la escala emulada de Playwright, el screencast de Chromium
entrega los cuadros a 1280×720.

No hagas clic en un `<select>` nativo en un guion (el Chromium completo abre su menú y la grabación
se traba): mueve el puntero hasta él y usa `selectOption`.

## Escribir o cambiar un guion

Cada video es un archivo en `guiones/` que exporta un `Guion` (ver `lib.ts`): su sección, la ruta
donde empieza, el segundo de la miniatura y `grabar(s)`, que recorre la página con una `Escena`:

- `await s.hablar(en, es)`: la voz dice `en` (subtítulos en inglés y en español) y espera a que
  termine;
- `await s.voz(en, es)`: empieza a decirla y sigue, para que lo que viene ocurra mientras la dice;
  la línea siguiente espera a que termine esta (con una pausa de respiración);
- `await s.esperarVoz()`: espera a que termine la línea en curso;
- `s.mover`, `s.clic`, `s.arrastrar`, `s.escribir`, `s.tecla`: el puntero y el teclado, a ritmo de
  persona;
- `s.mostrar(locator)`, `s.bajar(px)`: desplazar la página con suavidad;
- `s.pausar()` / `s.seguir()`: lo que pasa entre los dos no sale en el video (una compilación larga);
- `new Banco(s.page)`: dónde quedan en pantalla los agujeros del protoboard y las piezas fantasma
  de un armado guiado.

Escribe cada línea como texto literal entre comillas dobles: así `grabar.ts` la genera antes de
grabar y la grabación nunca espera a la voz. Los textos de la interfaz que usa el guion van en
inglés (la página está en inglés). Revisa cada video en cuadros sueltos (inicio, mitad y final) y
escúchalo antes de publicarlo.

## Tamaño

Cada video pesa como máximo 8 MB y todos juntos, 30 MB. `codificar.sh` muestra el total al
terminar. Si un video nuevo no cabe, sube `VIDEOS_CRF` o acórtalo.
