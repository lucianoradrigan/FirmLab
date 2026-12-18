# Colegio (Etapa 24)

FirmLab tiene dos secciones, con dos pestañas grandes arriba en todas las páginas:

- **Universidad**: el curso completo, como siempre (todas sus direcciones siguen iguales).
- **Colegio**: para el último ciclo escolar (14 a 18 años). Solo el **Arduino Uno** simulado con
  avr8js y solo el **lenguaje Arduino**: sin ESP-IDF, sin HAL, sin registros. Vive en `#/colegio`.

La primera vez, `#/bienvenida` pregunta «¿Universidad o Colegio?» y la elección se guarda en el
navegador. Quien ya usaba FirmLab antes de la Etapa 24 entra a Universidad sin que se le pregunte.

## Qué hay en Colegio

| Página | Dirección | Qué tiene |
|---|---|---|
| Panel | `#/colegio` | Cuatro tarjetas: Proyectos (con avance), Crea el tuyo, Piezas, Para docentes |
| Proyectos | `#/colegio/proyectos/COL-01…10` | Qué vas a construir (dibujo y 3D), materiales, armado con seguridad, simulador con pasos guiados que se marcan solos, qué aprendiste, desafío extra |
| Crea el tuyo | `#/colegio/crea` | El editor de Proyectos con solo el Uno, las piezas de Colegio y Arduino |
| Piezas | `#/colegio/piezas/<id>` | Las mismas piezas del catálogo (`nivel: "ambos"`) con textos de Colegio |
| Para docentes | `#/colegio/docentes` | Uso en clase, ruta del docente, planificación por proyecto, compras, modo docente |
| Glosario | `#/colegio/glosario` | 27 palabras explicadas en pocas líneas |

Los diez proyectos: 1 Mi primer LED · 2 Semáforo · 3 Botón que manda · 4 Perilla de brillo ·
5 Luz que se enciende sola · 6 Melodía · 7 Brazo que gira · 8 Medidor de distancia ·
9 Alarma con clave · 10 Proyecto final: barrera (la idea de OBJ-01, en versión de Colegio).

Colegio **no** muestra: la hoja de datos del chip (3D, registros), la teoría de los handbooks,
PCB/KiCad, el selector de framework, placas que no sean el Uno, el registro I²C detallado ni el
medidor de consumo avanzado.

## Sin Docker y sin Internet (Lite)

Todo Colegio funciona con el perfil Lite y sin red: cada proyecto trae su código y su `.hex`
compilado (`packages/sim-core/fixtures/uno/COL-*.hex`), que corre en avr8js dentro del navegador.
Lo que necesita un compilador (el servidor del curso o una instalación Standard) es probar un
código **cambiado** y el código de «Crea el tuyo»; sin compilador la página lo dice, y el código se
puede copiar o descargar para el IDE de Arduino.

El código de Colegio usa `#include <Servo.h>` y `#include <Keypad.h>`. El núcleo AVR de PlatformIO
no las trae: FirmLab tiene versiones propias pequeñas en `packs/firmware/arduino-uno-r3/lib`
(ver su README: el Servo solo funciona en D9 y D10). En un Uno real, con el IDE de Arduino, el
mismo código compila con las librerías oficiales.

## Fijar la sección para todo el curso

- Servidor: `FIRMLAB_SECCION=colegio` en `.env.deploy` (Caddy sirve `local-config.json` con la
  sección y la API aplica las reglas de Colegio al tutor). Ver [servidor.md](servidor.md).
- Notebook con el lanzador: `firmlab start --seccion colegio` (lo recuerda; `--seccion libre`
  vuelve a las dos).

Con la sección fija no aparece la otra pestaña y sus páginas llevan al inicio de esta. Es una ayuda
de presentación, no un control de acceso.

## Avance y privacidad

Los usuarios son menores de edad: Colegio no tiene cuentas ni pide datos personales. El avance de
cada proyecto (`firmlab-colegio-avance`), los proyectos propios (`firmlab-colegio-crea`), la
sección elegida y el modo docente quedan solo en el navegador. Ajustes → «Tu avance» descarga un
archivo que los lleva a otro computador.

## Modo docente y sus límites

El modo docente muestra la solución del desafío extra de cada proyecto, en su planificación
(`#/colegio/docentes/COL-xx`).

- **Sin login** (Lite, o un servidor con `FIRMLAB_DOCENTES=open`): un interruptor en «Para
  docentes», con la advertencia «las soluciones quedan visibles en este equipo».
- **Con login** (`AUTH=oidc` y `FIRMLAB_DOCENTES=docentes`, grupos separados por coma): solo los
  grupos docentes del login lo tienen, según `X-Auth-Request-Groups` (`GET /api/colegio`).

**Límite honesto:** el modo docente esconde las soluciones en la pantalla, pero no las protege.
Están en el repositorio público (`packs/firmware/arduino-uno-r3/labs/COL-xx/solucion/main.cpp`) y
dentro de los archivos de la guía que descarga el navegador. Quien sepa buscarlas las encuentra.

## PhD Radrigan en Colegio

En Colegio el tutor habla simple y cálido, nunca da la solución, solo trata temas del curso, no
pide ni guarda datos personales, sugiere hablar con un docente o un adulto de confianza ante temas
sensibles y nunca da instrucciones de red eléctrica, baterías LiPo ni tensiones sobre el USB. Ver
[asistente.md](asistente.md).

## Para cambiar o agregar un proyecto

1. El sketch en `packs/firmware/arduino-uno-r3/labs/COL-xx/src/main.cpp` (Arduino puro, sin `#if`
   ni registros, `Serial.begin(9600)`), la solución en `solucion/main.cpp` y `lab.json` con
   `{"nivel": "colegio"}`.
2. `make uno-fixtures` para el `.hex`; la prueba `packages/sim-core/src/parts/colegio-labs.test.ts`.
3. Piezas, materiales y verificaciones de los pasos en `apps/web/src/content/colegio/projects.ts`.
4. Textos en `apps/web/src/locales/{es,en}/colegio.json` (`projects.COL-xx`) y la planificación en
   `docentes.json`. La prueba de contenido revisa que estén completos en los dos idiomas.
