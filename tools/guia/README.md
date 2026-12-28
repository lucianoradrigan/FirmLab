# La guía de uso en PDF

`docs/guia-de-uso.pdf` explica cómo usar la plataforma, con capturas de verdad. Sale de:

| Archivo | Qué es |
| --- | --- |
| `guia.es.md` | El texto. Usa títulos de tres niveles, listas, tablas, avisos (`> `) y capturas: `[[fig:nombre\|pie de la imagen]]` |
| `capturas.mjs` | Las capturas, una por nombre: recorre la plataforma en español con un perfil limpio |
| `estilo.css` | El aspecto de la página |
| `armar.py` | Pasa el texto a PDF con Chrome y escribe el índice con sus páginas |

Hace falta Docker, Python 3, Google Chrome, `pdftotext` y la plataforma corriendo (con el tutor y el
servidor de compilación: algunas capturas los usan).

```sh
make guia                              # capturas y PDF
GUIA_CAPTURAS=no make guia             # solo el PDF, con las capturas ya tomadas
sh tools/guia/armar.sh banco tutor     # repite solo esas capturas y arma el PDF
```

`GUIA_URL` cambia la dirección (por defecto `http://127.0.0.1:5180`). Las capturas quedan en
`.cache/guia`, fuera de git. Mira el PDF completo antes de publicarlo.
