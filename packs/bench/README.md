# packs/bench — the bench's parts, breadboards and their data

Etapa 28B. The 3D models of the parts, the breadboards and the wire tip, made for FirmLab in the
`firmlab-modelos` workshop (Etapa 28A): **own models, MIT licence**, built in Blender from the parts'
datasheets (each part's sources and what is still to verify are in `parts.json`, `sources` and
`status`). No third-party model is used.

- `models/<id>.glb` and `models/<id>.png` (the still image of the parts drawer);
- `parts.json`: what the bench reads without loading a model (legs, moving and glowing nodes, size);
- `protoboards/<id>.json`: each breadboard's grid and which holes are joined inside it.

Installed (and checked against the contract) with
`node tools/models/instalar-piezas.ts <folder of the 28A delivery>`; do not edit them by hand.
