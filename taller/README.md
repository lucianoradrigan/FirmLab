# Talleres de FirmLab

Los dos talleres que alimentan la plataforma, que antes estaban en repositorios aparte. Cada uno se
usa desde su propia carpeta y sigue su README. Sus clones de trabajo (`vendor/`), los datos crudos y
las cachés no se versionan.

| Carpeta | Qué es |
|---|---|
| [`modelos/`](modelos/README.md) | Taller de modelos 3D: Blender en Docker, las placas rediseñadas y las piezas del banco (protoboards, LED, resistencias, sensores…). De aquí salieron los modelos de `packs/bench/` (Etapa 28A). |
| [`banco/`](banco/README.md) | Banco de pruebas con hardware real: firmware de diagnóstico y captura (ESP‑IDF), perfiles de placa, calibraciones, capturas resumidas y modelos de sensor validados. Funciona para cualquier placa con un perfil en `placas/<id>/placa.json`. |

Los comandos de cada README asumen que se ejecutan dentro de su carpeta. Donde un README clona
FirmLab en `vendor/firmlab`, el origen es este mismo repositorio.

Los dos talleres se trajeron aquí sin su historia de commits. Sus repositorios originales
(`firmlab-modelos`, `firmlab-banco`) ya no existen, así que esa historia no es pública: lo que
cuenta está en este repositorio desde la incorporación.

---

**English.** FirmLab's two workshops, formerly separate repositories: `modelos/` (3D models built
with Blender in Docker; the source of `packs/bench/`) and `banco/` (a real-hardware test bench:
diagnostic and capture firmware, board profiles, calibrations and validated sensor models). Run each
one from its own folder, following its README. Clones, raw data and caches are not versioned. They were
brought in without their commit history; the original repositories no longer exist, so that history
is not public.
