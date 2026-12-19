# Raspberry Pi 5 · notas del rediseño

- Modelo CAD oficial de Raspberry Pi Ltd, **licencia MIT**: `LICENSE-board-cad.txt` se conserva al lado del archivo en FirmLab; el `copyright` del GLB no cambia y `extras.redesign` deja escrito que se modificaron los materiales.
- **Sin geometría añadida** (sin bisel): solo materiales y sombras de contacto (2048 px). 369.865 → 367.551 triángulos por la recuantización de gltfpack.
- Máscara `#008c49`, el color que trae el CAD. Hay una duda de tono: el nombre del material del STEP dice `#004311`; **por verificar**.
- **Variante reducida** (`variante-reducida.glb`, aparte de la entrega): gltfpack `-si 0.5`, 270.047 triángulos (0,73×), 1.852 KB; también pasa la validación. Sirve si el FPS en equipos lentos importa más que el detalle fino.
