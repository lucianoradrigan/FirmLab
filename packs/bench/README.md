# packs/bench — the bench's parts, breadboards and their data

Etapa 28B. The 3D models of the parts, the breadboards and the wire tip, made for FirmLab in the
`firmlab-modelos` workshop (Etapa 28A): **own models, MIT licence**, built in Blender from the parts'
datasheets (each part's sources and what is still to verify are in `parts.json`, `sources` and
`status`). No third-party model is used.

- `models/<id>.glb` and `models/<id>.png` (the still image of the parts drawer);
- `citas.json`: each source opened on a date, what it says and what it corrects, or why it could not be
  opened (this one is edited by hand; the installer copies it into `parts.json`);
- `parts.json`: what the bench reads without loading a model (legs, moving and glowing nodes, size);
- `protoboards/<id>.json`: each breadboard's grid and which holes are joined inside it.

Installed (and checked against the contract) with
`node tools/models/instalar-piezas.ts <folder of the 28A delivery>`; do not edit them by hand.
