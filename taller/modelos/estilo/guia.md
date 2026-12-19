# Guía de estilo de los modelos 3D (R.2)

Lo que importa es cómo se ve **en el visor de FirmLab (three.js)**, no en Cycles. Todos los valores
se ajustaron mirando capturas del visor real (`scripts/capturar.sh`), con los mismos ángulos antes
y después (`estilo/angulos.json`).

## 1. El color de cada placa

No se copió ninguna foto al repo: solo el color en hex y de dónde salió.

| Placa | Máscara | Pads | Fuente | Estado |
|---|---|---|---|---|
| IM‑V2 | azul `#1a4590` | ENIG (oro) | Máscara: la foto del datasheet que entregó el dueño (instrucción de la Fase 1: «máscara azul»; el modelo verde era un error conocido). Pads: el diseño tiene BGA de 0,4 mm (BMM350, BMA530), que en la práctica exigen ENIG | **Azul: con fuente.** Tono hex y acabado de pads: **por verificar** contra la placa |
| Arduino Uno R3 | turquesa `#00878f` | HASL (estaño) | Paleta de la marca en arduino.cc (página del logo comunitario: `#00878F`) y la nota «The perfect teal» del blog oficial de Arduino (2014), sobre el color de las placas | Color: **con fuente oficial de la marca**; el tono exacto de la máscara y el acabado: **por verificar** |
| Raspberry Pi 5 | verde `#008c49` | ENIG | El CAD oficial de Raspberry Pi (MIT): el color que trae el STEP para el PCB. FirmLab lo convierte como lineal; aquí se conserva el que muestra hoy | Color: **con fuente (archivo del fabricante)**; pads: **por verificar** |
| Raspberry Pi Zero 2 W | verde `#1f7a3e` | ENIG | El color actual del modelo del curso | **Por verificar** |
| ESP32‑S3 DevKitC‑1 | `#14201c` (casi negro) | ENIG | El color actual del dibujo (token `--pcb` del tema claro). La guía de usuario de Espressif tiene fotos de la v1.0; no se copiaron | **Por verificar** |
| NUCLEO‑G474RE | `#14201c` (casi negro) | ENIG | El color actual del dibujo. La fuente sería la figura 1 del manual UM2505 de ST (vista superior de la MB1367) | **Por verificar**. Cambiarlo exige redibujar la serigrafía, que está pintada sobre el color del PCB en `nucleo-scene.ts` (Fase 2) |

## 2. Biblioteca de materiales (`estilo/materiales.json`)

glTF metallic‑roughness. Los colores van en sRGB; el script los pasa a lineal.

| Pieza | Base | Metálico | Rugosidad | Notas |
|---|---|---|---|---|
| Máscara (`mascara`) | color de la placa | 0 | 0,45 | Barniz `KHR_materials_clearcoat` 0,25 (rugosidad 0,3): three.js lo muestra como un brillo suave |
| Canto de FR4 (`sustrato`) | `#b9a878` | 0 | 0,7 | |
| Pads ENIG (`pad_enig`) | `#e9c46a` | 0,6 | 0,28 | |
| Pads HASL (`pad_hasl`) | `#d9dcde` | 0,5 | 0,34 | |
| Contactos dorados (`oro`) | `#e9c46a` | 0,6 | 0,3 | |
| Serigrafía | `#efeee6` | 0 | 0,8 | |
| Encapsulado (`epoxi`) | `#1b1c1f` | 0 | 0,52 | |
| Blindajes, USB, RJ45 (`metal`) | `#d4d8dc` | 0,55 | 0,34 | |
| Estaño de terminales (`metal_claro`) | `#e4e6e8` | 0,5 | 0,3 | |
| Conectores claros (`plastico_blanco`) | `#f1efe6` | 0 | 0,6 | JST |
| Conectores negros (`plastico_negro`) | `#202124` | 0 | 0,62 | |
| Bornes (`plastico_verde`) | `#2f9a46` | 0 | 0,55 | |
| Cerámicos | `#b48a62` | 0 | 0,5 | |
| Cristales | `#d4d8dc` | 0,55 | 0,3 | |
| Aberturas (`hueco`) | `#0b0b0c` | 0 | 0,9 | Zócalos: más oscuras que el plástico |
| PCB de un módulo, LED, `conservar` | su color | 0 | 0,45 / 0,25 / 0,5 | El LED con una emisión leve (0,15) |
| Con textura (`mascara_textura`, `metal_textura`, `epoxi_textura`) | su textura | como su pieza | | Serigrafía y etiquetas dibujadas (ESP32, NUCLEO) |
| `neutro` | `#8a8f95` | 0 | 0,6 | Lo que no clasifica; se reporta (ninguna placa terminó con piezas sin clasificar) |

### Por qué los metales no van a 1

En el visor actual no hay mapa de ambiente: un material con metálico 1 no tiene nada que reflejar
y three.js lo pinta casi negro (primera iteración de la IM‑V2: el D‑sub, el RJ45 y el blindaje del
ESP32 salieron negros). Con 0,5–0,6 y una base clara se leen como metal con la luz de hoy, y siguen
viéndose bien con el ambiente que propone la R.7.

## 3. Sombras de contacto

Oclusión ambiental horneada en Cycles (CPU) sobre las capas visibles del PCB principal, a una
textura propia (`occlusionTexture` de glTF), con un UV propio proyectado desde arriba (o desde
abajo, en la máscara inferior de la IM‑V2). Distancia 5–6 mm, 48 muestras. three.js la aplica a la
luz indirecta (hemisférica y, con la R.7, al ambiente), no a las luces directas: por eso el efecto
es suave. Se descartaron los colores de vértice: las capas del PCB son pocos triángulos grandes y
no tienen vértices donde guardar la sombra.

## 4. Presupuestos

- GLB final ≤ 1,5× el actual y ≤ 8 MB.
- Texturas ≤ 1024 px; 2048 solo para el PCB principal de la IM‑V2 y la Pi 5 (placas grandes con
  muchos componentes, donde 1024 deja sombras borrosas de 1 mm por texel).
- Triángulos ≤ 1,2×, salvo el bisel del canto del PCB (0,25 mm) en Uno, Zero, ESP32 y NUCLEO.

## 5. Doble cara

Cada material nuevo hereda `doubleSided` del material que reemplaza. Los modelos CAD (IM‑V2, Pi 5) ya venían con doble cara y la conservan; los dibujados no la tenían. Blender crea los materiales con doble cara por defecto, y en el render por software eso costaba un tercio del FPS.
