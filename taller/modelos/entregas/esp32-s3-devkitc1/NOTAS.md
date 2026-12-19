# ESP32‑S3 DevKitC‑1 · notas del rediseño

- Hoy es un **dibujo en código** (`esp32-scene.ts`). Se exportó desde el visor a GLB con GLTFExporter (`scripts/exportar-dibujo.sh`): 6 piezas, sus anclas y las del `board.json`.
- La cara superior **conserva su serigrafía dibujada** (textura de 2048 px de ancho, declarada) con acabado de máscara barnizada; el color de la máscara es el del dibujo, `#14201c`, **por verificar**.
- Blindaje del WROOM‑1 con su etiqueta: metal. Pines: dorados. Bisel de 0,25 mm; sombras de contacto a 1024 px.
- Usarlo en FirmLab es un cambio de la Fase 2 (`entregas/fase2-cambios.md`): se pierden los contornos de tinta, las ondas de la antena y el color del PCB por tema.
