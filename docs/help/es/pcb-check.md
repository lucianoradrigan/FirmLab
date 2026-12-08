---
title: Revisar tu proyecto KiCad
summary: Sube tu proyecto de KiCad en un ZIP y recibe el ERC y el DRC explicados, con enlaces al handbook.
---
## Qué hace

[Revisa tu diseño](#/pcb/check) corre el **ERC** (esquemático) y el **DRC** (placa) de KiCad 10 sobre tu proyecto, en el servidor de la plataforma. Cada violación trae una explicación y un enlace a la sección del handbook que la trata.

## Cómo se usa

1. En KiCad, guarda el proyecto y ciérralo.
2. Haz un ZIP de la carpeta del proyecto (los archivos `.kicad_pro`, `.kicad_sch` y `.kicad_pcb` y las librerías locales).
3. Súbelo en la página de revisión y espera unos segundos.

El servidor no guarda nada: el proyecto se revisa en una carpeta temporal que se borra al terminar.

## Antes de revisar

Las [calculadoras](#/pcb/calculators) dimensionan pistas, pull-ups y filtros, y el [proyecto de referencia](#/pcb/reference) muestra una placa sin errores y una copia con un error de DRC conocido.
