# IM‑V2 · notas del rediseño

- **Máscara azul** `#1a4590` en las dos caras (el modelo de hoy es verde: error conocido). Fuente: la foto del datasheet del dueño; el tono exacto, **por verificar** con la placa.
- Pads y vías en **ENIG** (oro), por los BGA de 0,4 mm. **Por verificar**.
- D‑sub, RJ45, USB‑C y el blindaje del ESP32‑S3‑WROOM‑2: metal (metálico 0,55, rugosidad 0,34). Bornes verdes `#2f9a46`, JST blancos `#f1efe6`, canto de FR4 `#b9a878`, el PCB del RFM95W conserva su verde.
- Sombras de contacto horneadas (Cycles, 48 muestras, 6 mm) en las dos máscaras, 2048 px cada una.
- **Geometría del diseño intacta**: ni una pieza movida ni reescalada; 296.527 → 295.916 triángulos (gltfpack vuelve a cuantizar; no se simplificó). Las 20 anclas, sus `extras.lights` y los 48 nombres que usa el visor: idénticos (0,0000 mm).
- gltfpack avisa «position data has significant error (6%)» al cuantizar: es el mismo paso que usa FirmLab hoy (`-cc -kn -ke -km`), sin `-si`.
- © InertialMetrics: el `copyright` del archivo no cambia.
