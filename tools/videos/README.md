# Los videos de demostración

Ocho videos cortos, sin voz y con subtítulos, que muestran la plataforma de verdad: un navegador
que la recorre como una persona, con el puntero visible. Están en `docs/media/videos/` y se ven en
la portada (sección «Videos»), en «Para docentes» (V2, V3 y V4) y en el README.

| Video | Qué muestra |
| --- | --- |
| `v1-que-es-firmlab` | La portada, un proyecto de Colegio y un lab de Universidad |
| `v2-colegio-primer-circuito` | El banco: LED y resistencia, el aviso del LED al revés, el código y el LED que parpadea |
| `v3-colegio-sensor-servo` | COL-10: el sensor de distancia mueve el servo, en 3D y en 2D |
| `v4-colegio-docentes` | La planificación, las soluciones, el modo docente y ocultar «Ármalo por mí» |
| `v5-universidad-lab-guiado` | SEN-01: un paso que se marca a mano, otro que se comprueba solo, una pista |
| `v6-universidad-buses` | Un proyecto con BME688 (I²C), una pantalla ST7789 (SPI) y un HC-SR04: esquemático, 3D y KiCad |
| `v7-universidad-qemu-nack` | SEN-03 en QEMU: el registro I²C y los NACK al quitar una espera |
| `v8-universidad-hoja-de-datos` | El descenso de la placa al die y los pines con sus funciones |

Por cada video hay:

- `<id>.mp4`: H.264 de 1280×720, sin audio, el que usa la plataforma con sus subtítulos aparte;
- `<id>.es-subtitulado.mp4`: el mismo con los subtítulos en español quemados, para compartir;
- `<id>.es.vtt` y `<id>.en.vtt`: los subtítulos;
- `<id>.webp`: la miniatura; y para V1, `v1-clip.webp`, el fragmento animado del README.

## Regenerarlos

Hace falta Docker y la plataforma corriendo (`make up`). Después:

```sh
make videos                 # los ocho
make videos VIDEOS="v2 v6"  # solo esos (sirve el prefijo)
```

`grabar.sh` comprueba que la plataforma responda, graba con Playwright y Chromium en la imagen
`mcr.microsoft.com/playwright` y codifica con ffmpeg en `jrottenberg/ffmpeg`. No instala nada en
tu equipo salvo `tools/videos/node_modules` (solo `playwright-core`). Tarda unos dos minutos por
video.

Variables útiles:

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `VIDEOS_URL` | La plataforma que se graba | `http://127.0.0.1:5180` |
| `VIDEOS_CRF` | Calidad de H.264: más alto, más liviano | `30` |
| `VIDEOS_CPUS` | Núcleos para el navegador | `4` |
| `VIDEOS_DEBUG=1` | Guarda capturas de cada paso en `.cache/videos/<id>/` | apagado |

Si un guion falla, queda una captura en `.cache/videos/<id>-error.png` y la línea del guion que
falló. Los cuadros crudos quedan en `.cache/videos/` (fuera de git).

Se graba con un perfil limpio (sin datos de nadie), en tema claro, en español y a 1280×720. Si la
plataforma corre en un equipo sin GPU, el banco 3D se dibuja por software: va más lento, pero el
video sale igual porque el tiempo se mide en los cuadros que llegan.

## Escribir o cambiar un guion

Cada video es un archivo en `guiones/` que exporta un `Guion` (ver `lib.ts`): su sección, la ruta
donde empieza, el segundo de la miniatura y `grabar(s)`, que recorre la página con una `Escena`:

- `s.contar(es, en)`: un subtítulo y el tiempo para leerlo (unos 14 caracteres por segundo); se
  apaga al terminar ese tiempo;
- `s.decir(es, en)`: un subtítulo que sigue mientras ocurre lo que viene después;
- `s.mover`, `s.clic`, `s.arrastrar`, `s.escribir`, `s.tecla`: el puntero y el teclado, a ritmo de
  persona;
- `s.mostrar(locator)`, `s.bajar(px)`: desplazar la página con suavidad;
- `new Banco(s.page)`: dónde quedan en pantalla los agujeros del protoboard y las piezas fantasma
  de un armado guiado, para arrastrar piezas en el banco.

Los subtítulos se escriben en español y en inglés en el mismo guion. Revisa cada video en cuadros
sueltos (inicio, mitad y final) antes de publicarlo, por ejemplo:

```sh
ffmpeg -i docs/media/videos/v2-colegio-primer-circuito.es-subtitulado.mp4 \
  -vf "select='eq(n\,300)+eq(n\,1200)+eq(n\,2400)',scale=640:-2,tile=3x1" -frames:v 1 revisar.png
```

## Tamaño

Cada video pesa como máximo 4 MB y todos juntos, 25 MB. `codificar.sh` muestra el total al
terminar. Si un video nuevo no cabe, sube `VIDEOS_CRF` o acórtalo.
