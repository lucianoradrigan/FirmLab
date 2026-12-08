# ESP-IDF Firmware Programming in Embedded Systems — Expanded v5

**Author:** Luciano Radrigan Figueroa  
**Target:** ESP32-S3  
**Editorial reference:** ESP-IDF v5.5.6 for added examples; review API compatibility before using v6.x.  
**LaTeX:** pdfLaTeX, main file `main.tex`.

This is an incremental educational expansion of the original 38-page v4. The original images and chapter order remain; eight new `supplements/*.tex` modules have been inserted before the reference section. The expanded compiled edition contains 61 pages.

## Build on Overleaf
1. Upload the ZIP as a **new project**.
2. Set **Main document** to `main.tex` and **Compiler** to `pdfLaTeX`.
3. Compile. The 18 original figures, four new TikZ diagrams, and all C source listings are present in the repository.

## Classroom firmware starters
`lab_projects/` contains four self-contained *project structures* (CMake + main.c + README). They are teaching examples, not prebuilt binaries. In a matching activated ESP-IDF terminal:

```sh
cd lab_projects/01_freertos_pipeline
idf.py set-target esp32s3
idf.py build
idf.py -p PORT flash monitor
```

Adapt pins to the real board and read each exercise before powering hardware. ESP-IDF and a real ESP32-S3 were **not available** in the document authoring environment; therefore the C project builds and on-board behavior **have not been certified**. Official ESP-IDF API documentation was consulted for compatibility.

## Verified in this edition
- LaTeX: compiled with `latexmk -pdf`, 61 pages, no undefined references or overfull boxes.
- Host mathematical checks: `python -m unittest discover -s tools -p 'test_*.py' -v`: seven tests passed.
- Inspected rendered pages including cover, contents, body/theoretical additions and source listings.

## Deliverable audit
See `INFORME_AUDITORIA_FIRMWARE_v5.md` for the prioritized findings, precise original file locations, changes and pending tests.
