# La teoría: de los handbooks LaTeX a `#/theory`

El LaTeX de los handbooks (`packs/courses/<curso>/source/`) es la **fuente de verdad**. La web no lee LaTeX ni HTML: lee un JSON por sección que genera `packages/content-tools` y que se **commitea**. Así la web compila sin pandoc ni TeX.

```
make theory
  1. content-tools prepare   main.tex → .cache/theory/<curso>/flat.tex   (\input resueltos)
                                        .cache/theory/<curso>/tikz/<hash>.tex (cada dibujo TikZ, standalone)
  2. tikz-to-svg.sh  (docker firmlab/texlive)  pdflatex + pdftocairo → packs/courses/<curso>/theory/figures/<hash>.svg
  3. pandoc 3.6.4 (docker, sin red)  flat.tex → .cache/theory/<curso>/pandoc.json
  4. content-tools convert   pandoc.json → packs/courses/<curso>/theory/index.json + units/<id>.json
  5. content-tools translate translations/es/ + theory/ → theory/es/   (solo los cursos traducidos)
```

## Qué hace cada paso

- **prepare** (`src/latex.ts`):
  - Resuelve los `\input`.
  - Cambia cada `tikzpicture` por `\includegraphics{@tikz/<hash>.svg}`. El hash es el del documento completo del dibujo, así que un SVG existente corresponde exactamente a su fuente y solo se recompila lo que cambió.
  - Marca las ecuaciones numeradas para que la numeración coincida con la del PDF.
  - Convierte `\includepdf` en un enlace.
  - Agrega las macros del `.sty` que pandoc no sabe leer (`prelude` en `src/courses.ts`).
- **convert** (`src/convert.ts`):
  - Divide el libro por encabezados. El primer nivel (partes o capítulos) forma los grupos, el siguiente forma las unidades y los demás quedan como subtítulos dentro de la unidad.
  - Numera las secciones, figuras, tablas y ecuaciones como LaTeX (article o report).
  - Resuelve cada `\ref` a su unidad y su ancla.
  - Deja las figuras excluidas (`EXCLUDED_MEDIA`) como marcador con su pie.
  - Falla ante cualquier nodo de pandoc que no conozca, para que nada se pierda en silencio.
- **El modelo de datos** (`packages/pack-schema/src/theory.ts`):
  - Bloques: párrafos, listas, código, ecuaciones en TeX (las muestra KaTeX), figuras, tablas, recuadros del handbook (`labbox`, `warningbox`, `engineeringrule`…) y notas.
  - Inlines: énfasis, código, fórmulas, enlaces y referencias cruzadas.

## Verificación

- `make theory` termina con un error si alguna sección del LaTeX no llegó. Imprime por curso `sectioning N/N`, las figuras, los TikZ, las excluidas, las ecuaciones, las tablas y el código.
- `packages/content-tools` (tests, sin pandoc) comprueba sobre lo commiteado:
  - Cada `\part`, `\chapter` y `\section` del LaTeX está en el índice.
  - Todo valida contra el esquema.
  - Cada referencia cruzada apunta a una unidad y un ancla que existen.
  - Cada figura mostrada existe, y cada excluida conserva su cita.
- La web (`src/features/theory/theory.test.ts`) comprueba:
  - KaTeX compone todas las fórmulas de los dos handbooks.
  - `map.json` solo nombra unidades, lecciones, placas y piezas que existen.
  - Cada lab del handbook (ESP‑21…26, ST‑21, ST‑26) tiene su sección.

## Teoría ↔ práctica: `packs/courses/map.json`

Se escribe a mano. Cada entrada une una unidad con los laboratorios (`lessons`), las placas (`boards`) y las piezas del kit (`parts`) que la llevan a la práctica. En la web, cada sección muestra "Llévalo a la práctica"; cada lección, "La teoría de este lab"; y cada placa, "Teoría sobre esta placa". El JSON Schema está en `packages/pack-schema/schema/theory-map.schema.json`.

## Cambiar el texto

Corrige el `.tex`, ejecuta `make theory` y commitea juntos la fuente y `theory/`. Los ids de las unidades salen del título: si renombras una sección, `map.json` puede quedar apuntando a un id viejo, y los tests lo marcan.

## La traducción al español (Línea P, P8.8)

El handbook de PCB se puede leer en español en la vista Web. El LaTeX sigue en inglés y es la fuente; la traducción va aparte y se escribe a mano:

- `packs/courses/<curso>/translations/es/<unidad>.json`: el título y cada texto de la unidad, en inglés (la clave) y en español. `_course.json`: el subtítulo y los capítulos.
- Un texto se escribe en una línea con marcas simples: `**negrita**`, `*cursiva*`, `` `código` ``, `$fórmula$`, `^{}`, `_{}`, `{br}` y `[texto]{1}` para el primer enlace o referencia de ese texto. Las fórmulas, el código y los enlaces no se cambian. Los menús de KiCad van en español y en inglés.
- `node packages/content-tools/src/cli.ts translate` (o `make theory`) escribe `theory/es/units/<id>.json` y `theory/es/titles.json`, que son generados.

**Si el original cambia**, su traducción deja de coincidir. La web muestra ese texto en inglés y lo cuenta en el aviso, y la prueba `translate.test.ts` falla y nombra la unidad y el texto. Para arreglarlo: pon la traducción del texto nuevo, quita la del viejo y vuelve a generar.

**Aviso «Traducción sin revisar»:** sale mientras el archivo de la unidad diga `"reviewed": false`. Al aprobar una unidad, cambia ese valor a `true` y vuelve a generar. El lector siempre puede pasar al original en inglés, y el libro (PDF) sigue en inglés, igual que los rótulos dentro de los dibujos.

## Agregar un curso

1. Copia su fuente a `packs/courses/<id>/source/`, sin material de terceros que no se pueda redistribuir (ver `THIRD_PARTY_NOTICES.md`).
2. Agrégalo a `COURSES` en `packages/content-tools/src/courses.ts`, con su numeración, sus macros propias (`prelude`) y sus recuadros (`boxArgs`, `boxTitles`), y a `COURSES` en el `Makefile`.
3. Ejecuta `make theory`. Si aparece un nodo desconocido, agrega su conversión en `convert.ts` con un test.
4. Enlaza sus secciones en `map.json`.

## El lector: vista Libro y vista Web (Etapa 10.5)

`#/theory/<curso>/<unidad>` abre el handbook como un libro: los capítulos a la izquierda (un cajón en el teléfono, con buscador y una marca en lo leído) y, a la derecha, una de dos vistas:

- **Libro**: el PDF del handbook en el visor de PDF.js (`pdfjs-dist`, Apache‑2.0, el worker es un archivo de la build: sin CDN). Tiene desplazamiento continuo, zoom, número de página y búsqueda. Al elegir un capítulo, salta a la página y a la altura de su título. Al desplazarse, el índice marca el capítulo que está en pantalla.
- **Web**: el texto convertido (`?view=web`). Es lo que enlazan el asistente y las referencias cruzadas (`?at=<sección>`).

Si la build no trae los PDF, el lector abre en Web y lo dice. Lo leído se guarda en el navegador (`firmlab.theory.read`).

### `make theory-pdf`

```
make theory-pdf                 # variante pública (la única que se sirve)
make theory-pdf VARIANT=private # copia del dueño, con las figuras excluidas; nunca se sirve
```

- Compila los dos handbooks con `latexmk` en la imagen `firmlab/texlive` (`infra/docker/texlive.Dockerfile`, incluida en `make images`), sobre una copia en `.cache/theory-pdf/`.
- **Variante pública:** cada figura de `packs/courses/excluded-media.txt` (las imágenes térmicas de terceros y el retrato) se cambia por un marcador «Figure not included (license)» y conserva su pie. La compilación **falla** si el registro de `latexmk` (`-recorder`) muestra que se leyó un archivo excluido.
- `apps/web/tools/theory/check-public-pdf.mjs` comprueba el PDF público:
  - que el número de marcadores sea igual al de citas excluidas en el `.tex`;
  - que no tenga adjuntos;
  - que tenga marcadores (outline).
- El mismo script escribe `<curso>.pages.json`: la página y la altura de cada unidad, sacadas del outline del PDF.
- Salida: `.cache/theory-pdf/public/{manifest.json,<curso>.pdf,<curso>.pages.json}`. La web la sirve en `theory-pdf/` y la copia a `dist/`. El service worker guarda cada PDF la primera vez que se abre (*network first*).
- Firmware v9: 216 páginas, 9,5 MB. PCB v12: 195 páginas, 16 MB, con 14 figuras sustituidas (manifest.json de la compilación del 2026-12-06).
- `make handbook-pdf` queda como alias de `make theory-pdf`: el antiguo `handbook-pdf.sh`, que usaba TeX del host, se eliminó.

**Límites conocidos:** para 5 unidades de PCB y 1 de firmware, la página es aproximada, porque el outline del PDF no las nombra igual. En esos casos se usa la página de su grupo. Las unidades de introducción repiten el título de su grupo.

## Requisitos en el host

Solo Docker. pandoc (`pandoc/core:3.6.4`), TeX Live con `tikz`, `tcolorbox` y `standalone`, y poppler corren en contenedores (`make images`). El host ya no necesita TeX ni para `make theory` ni para el PDF.
