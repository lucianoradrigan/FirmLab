# Cursos

Fuentes LaTeX (Overleaf) de los handbooks del curso, del mismo autor, publicados bajo MIT con sus referencias.

| Carpeta | Handbook | Material excluido (ver `THIRD_PARTY_NOTICES.md`) |
|---|---|---|
| `firmware-v9/source/` | *Embedded Systems and Firmware Engineering Handbook* v9 | — |
| `pcb-v12/source/` | *PCB Design Engineering Handbook* v12 | `assets/thermal_source/` (imágenes de un PDF de terceros sin licencia; el texto ya no las usa: hay dibujos propios) y `assets/author_portrait.png` (pendiente) |

| Archivo | Qué es |
|---|---|
| `<curso>/theory/` | La teoría que lee la guía (`#/theory`), **generada** por `make theory` desde el LaTeX: `index.json`, una `units/<sección>.json` por sección y `figures/<hash>.svg` (los dibujos TikZ compilados). No se edita a mano: se corrige el `.tex` y se regenera. Ver [`docs/teoria.md`](../../docs/teoria.md) |
| `pcb-v12/translations/es/` | La traducción al español del handbook de PCB, escrita aparte y ligada a cada texto del original. **Sin revisar por el autor** (`"reviewed": false`). `content-tools translate` la une a la teoría en `theory/es/`, que es generada. Ver [`docs/teoria.md`](../../docs/teoria.md) |
| `pcb-v12/kicad/` | Proyectos KiCad 10 de referencia: un shield de 2 capas para la DevKitC‑1 y una copia con un error de DRC conocido. Los **genera** `make kicad-ref` (`generate.py` + `build.sh`) junto con sus vistas (`views/`). Ver [`docs/kicad.md`](../../docs/kicad.md) |
| `map.json` | Escrito a mano: qué laboratorios, placas y piezas del kit llevan a la práctica cada sección. Lo validan los tests |

**Compilación del PDF:** `make theory-pdf` (alias `make handbook-pdf`) compila los dos handbooks con `latexmk` en Docker (`firmlab/texlive`), sobre una copia en `.cache/theory-pdf/`. Las imágenes de `excluded-media.txt` se cambian por un marcador y su cita sigue en el pie; la compilación falla si se lee alguna. Ese PDF público es el que muestra la vista Libro del lector de teoría ([`docs/teoria.md`](../../docs/teoria.md)). `VARIANT=private` compila la copia del dueño con las figuras originales: nunca se sirve. Para un PDF definitivo publicable, reemplaza esas figuras por otras propias en la fuente.

**Versión más nueva sin usar:** `source/Handbook_PCB_v15_Overleaf.zip` (en la carpeta local de insumos, fuera de git) trae una versión posterior del handbook de PCB (v15). La plataforma sigue usando v12 hasta que el dueño decida migrar.

**Corrección hecha en la Etapa 4:** `firmware-v9/source/supplements/08_validation_appendix.tex` tenía tres `\texttt` dañados (un tabulador en lugar de `\t`, por lo que el PDF imprimía «exttt»).
