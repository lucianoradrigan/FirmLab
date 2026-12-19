# Informe · Fase 1 de los modelos 3D

Las seis placas quedaron rediseñadas y **validadas**: anclas, nombres, caja, marco y presupuestos
idénticos o dentro del límite. Ninguna quedó fuera. FirmLab no se tocó y no hubo push. La revisión
está en `entregas/revision.html`: se abre sin red y permite marcar «apruebo» o «cambiar» y
exportar las decisiones a un .md.

## Placas

| Placa | Validación | Tamaño | Triángulos | FPS antes → después · con luz propuesta |
|---|---|---|---|---|
| IM‑V2 | ✅ | 1.570 → 2.202 KB (1.40×) | 296.527 → 295.916 | 0.6 → 0.7 · 0.2 |
| Arduino Uno R3 | ✅ | 90 → 112 KB (1.24×) | 960 → 1.056 | 15.8 → 14.9 · 6.0 |
| Raspberry Pi Zero 2 W | ✅ | 142 → 117 KB (0.83×) | 1.812 → 1.908 | 23.0 → 22.7 · 9.2 |
| Raspberry Pi 5 | ✅ | 1.745 → 2.199 KB (1.26×) | 369.865 → 367.551 | 2.1 → 2.1 · 0.8 |
| ESP32‑S3 DevKitC‑1 | ✅ | 505 → 231 KB (0.46×) | 3.684 → 3.780 | 19.6 → 16.4 · 6.5 |
| NUCLEO‑G474RE | ✅ | 457 → 177 KB (0.39×) | 2.472 → 2.568 | 18.4 → 15.2 · 6.3 |

FPS: render por software (SwiftShader) a 2 CPU, vista isométrica, la placa girando 6 s, media de dos rondas por condición, en la misma máquina y el mismo día (`entregas/capturas/fps-comparado.json`; las rondas del «antes» se tomaron una hora antes que las otras, con la CPU compartida, así que diferencias de ±1 FPS son ruido). Sirve para comparar, no es el FPS de una GPU. Los modelos nuevos quedan a la par de los de hoy (ESP32 y NUCLEO bajan ~17 %: pasan de dibujo en código a archivo con texturas); **la luz propuesta cuesta mucho en software** (60–70 % menos FPS) porque el ambiente se evalúa en cada píxel. En una GPU ese costo es menor, pero conviene medirlo en un equipo modesto antes de aprobarla.

**Listas para la Fase 2:** IM‑V2, Arduino Uno R3, Raspberry Pi Zero 2 W y Raspberry Pi 5 (se
reemplaza el archivo; no hay que tocar código).

**Listas, pero con una decisión pendiente:** ESP32‑S3 DevKitC‑1 y NUCLEO‑G474RE. Hoy se dibujan
en código; usar el GLB pierde los contornos de tinta, las ondas de la antena y el color del PCB
por tema (`entregas/fase2-cambios.md`, §2).

## Colores: con fuente y por verificar

| Placa | Con fuente | Por verificar |
|---|---|---|
| IM‑V2 | Máscara **azul** (foto del datasheet del dueño) | Tono exacto `#1a4590`; acabado ENIG |
| Uno | Turquesa `#00878f` (paleta oficial de Arduino, arduino.cc) | Tono exacto de la máscara; acabado HASL |
| Pi 5 | Verde `#008c49` (CAD oficial) | El STEP nombra `#004311`: cuál es; acabado ENIG |
| Zero 2 W | — | Verde `#1f7a3e` (el de hoy); ENIG |
| ESP32‑S3 | — | `#14201c` (el del dibujo) |
| NUCLEO | — | `#14201c` (el del dibujo; fuente posible: UM2505, figura 1) |

Detalle y biblioteca PBR: `estilo/guia.md`.

## Decisiones

- Decidí desempacar los modelos (meshopt) con gltf-transform antes de Blender, porque el
  importador de Blender 4.5 no lee `EXT_meshopt_compression`; para cambiarlo,
  `tools-node/desempacar.mjs`.
- Decidí guardar el nombre y los `extras` de cada nodo dentro de `extras.fm` durante el paso por
  Blender y devolverlos después, porque Blender corta los nombres a 63 bytes y renombra los
  repetidos; para cambiarlo, `scripts/restaurar.py nombres`.
- Decidí volver a empaquetar con gltfpack 1.1.0 y las mismas opciones de FirmLab, **sin `-si`**,
  porque simplificar otra vez cambiaría la geometría del diseño; la simplificación queda como
  variante aparte (Pi 5); para cambiarlo, `gltfpack` en `placas/<id>.json`.
- Decidí hornear la oclusión ambiental a una textura con UV propio (proyección desde arriba o
  desde abajo) solo en las capas del PCB, porque son pocas caras grandes donde los colores de
  vértice no guardan nada; para cambiarlo, `horneado` en `placas/<id>.json`.
- Decidí que el modelo de origen se lea siempre del commit del clon, porque el árbol de trabajo
  puede tener un modelo rediseñado puesto para las capturas (me pasó: la IM‑V2 se rediseñó dos
  veces y salió con piezas en gris neutro; se rehízo); para cambiarlo, `scripts/placa.sh`.
- Decidí dejar los metales en metálico 0,5–0,6 y no en 1, porque el visor actual no tiene mapa
  de ambiente y un metal puro se ve negro; para cambiarlo, `estilo/materiales.json`.
- Decidí biselar 0,25 mm solo el canto del PCB de las placas dibujadas (Uno, Zero, ESP32, NUCLEO)
  y no la IM‑V2 ni la Pi 5, porque esas dos son CAD y no se les añade geometría; para cambiarlo,
  `geometria.bisel_objetos`.
- Decidí permitir texturas de 2048 px solo donde la placa lo declara con su motivo (el horneado de
  IM‑V2 y Pi 5; la serigrafía dibujada de ESP32 y NUCLEO); para cambiarlo, `presupuesto` y
  `horneado.px` en `placas/<id>.json`.
- Decidí exportar ESP32 y NUCLEO con el tema claro, porque sus colores salen de los tokens CSS;
  para cambiarlo, `colorScheme` en `scripts/exportar-dibujo.mjs`.
- Decidí proponer la luz con RoomEnvironment (generado en código, sin HDRI descargado) y el tone
  mapping **neutro** de Khronos en lugar de AgX o ACES, porque los dos últimos cambian los
  colores de marca (el turquesa del Uno, el azul de la IM‑V2); para cambiarlo,
  `studioLight()` en el parche.
- Decidí que cada material herede la doble cara del original, porque Blender los crea con doble
  cara y eso le costaba un tercio del FPS al render por software (Uno 16 → 10; corregido, 15). Lo
  encontré descartando el barniz, la oclusión y la cuantización, que no influían; para cambiarlo,
  `use_backface_culling` en `scripts/redisenar.py`.
- Decidí medir el FPS con SwiftShader (render por software) a 2 CPU y sin la corrección de
  oclusores de la Etapa 18, porque es lo que tiene `main`; los números sirven para comparar antes
  y después, no como FPS real en una GPU.

## La luz propuesta (R.7)

`entregas/visor-iluminacion.patch` (contra `main`, `ee8521f`): ambiente RoomEnvironment por
PMREM con intensidad 0,5, hemisférica 1,7 → 1,0, tone mapping neutro, exposición 0,9. Solo para
modelos de archivo; las escenas dibujadas no cambian. No anima nada (respeta
`prefers-reduced-motion`) y funciona igual en los dos temas, porque el fondo sigue siendo el del
tema. Pasa `tsc` y `eslint` en el clon. Cuesta 60–70 % del FPS en render por software (tabla de arriba). Mi lectura: los metales ganan algo de relieve, pero la
mejora es pequeña frente a la de los materiales. La grilla 2×2 de cada placa en la galería
permite decidir.

## Qué necesita la Fase 2

Detalle en `entregas/fase2-cambios.md`:

- **Archivos:** copiar los seis `board.glb` a sus packs (Pi 5 a `board-cad.glb`); para ESP32 y
  NUCLEO, `board.json` → `model3d: {"src": "models/board.glb", "frame": "board"}`.
- **Pruebas que pueden cambiar:** `packages/pack-schema/src/models.test.ts` (tamaños y nodos: se
  cumplen); los hashes `modelSha256` de los archivos de calibración `?calibrate` (avisarán «otra
  versión del modelo»); las que esperan `procedural` para ESP32 y NUCLEO
  (`nucleo-anchors.test.ts`, `glb-scene`, `models.ts`); `tools/board3d/step_board.py stamp` y
  `pi5_cad.py stamp`, que regenerarían el modelo viejo si se vuelven a correr.
- **Imágenes de la portada:** regenerar las seis `apps/web/src/assets/board-renders/<id>.webp`
  con `tools/board3d/renders.sh`.

## El visor de revisión

Queda corriendo en http://127.0.0.1:5293 con los modelos nuevos y la luz actual (el clon, sin
commits). Para detenerlo:

```sh
docker stop banco-modelos-web && docker rm banco-modelos-web
```
