# Integration record — v4 to expanded v5

- **Unchanged:** cover design, original 18 figures, most of `body.tex`, page layout and 11 pt sans-serif styling.
- **main.tex:** added only the standard math packages `amsmath`, `amssymb` and a matching `labbox` tcolorbox environment.
- **body.tex:** appended eight `\input{supplements/...}` before existing references; corrected one PowerShell environment variable; replaced one unbreakable path; added explicit warnings beside MQTT, TCP and microSD fragments.
- **Eight modular sections:** architecture/timing; electrical serial design; ADC; RTOS reliability; networks/security; storage/power/OTA; seven labs; validation matrix and source appendices.
- **Four practical lab projects:** valid CMake project layout and commented C starter files; hardware build pending.
- **Utilities:** Python arithmetic worksheet and seven automated host tests.
- **Validation:** PDF from pdfLaTeX, references and overflows checked; generated figures inspected. No ESP-IDF target compilation or physical lab claims.
