# Colegio (Etapa 24)

FirmLab tiene dos secciones, con dos pestañas grandes arriba en todas las páginas:

- **Universidad**: el curso completo, como siempre (todas sus direcciones siguen iguales).
- **Colegio**: para el último ciclo escolar (14 a 18 años). Solo el **Arduino Uno** simulado con
  avr8js y solo el **lenguaje Arduino**: sin ESP-IDF, sin HAL, sin registros. Vive en `#/colegio`.

La primera vez, `#/` muestra la **portada** (Etapa 28.1.3): qué es FirmLab y las dos secciones en
dos tarjetas, «Entrar a Universidad» y «Entrar a Colegio». La elección se guarda en el navegador: la
próxima vez `#/` entra directo a esa sección, y el logo lleva de vuelta a la portada (`#/inicio`).
La dirección antigua `#/bienvenida` lleva a la portada. Quien ya usaba FirmLab antes de la Etapa 24
entra a Universidad sin pasar por ella. Con la sección fija (`FIRMLAB_SECCION`) no hay portada:
`#/`, `#/inicio` y el logo van directo a esa sección.

## Qué hay en Colegio

| Página | Dirección | Qué tiene |
|---|---|---|
| Panel | `#/colegio` | Cuatro tarjetas: Proyectos (con avance), Crea el tuyo, Piezas, Para docentes |
| Proyectos | `#/colegio/proyectos/COL-01…14` | Qué vas a construir (dibujo y esquema), materiales, armado con seguridad, el banco 3D con montaje guiado y el simulador, pasos de código que se marcan solos, qué aprendiste, desafío extra |
| Crea el tuyo | `#/colegio/crea` | Un banco vacío con el cajón del kit, y las listas de pines del editor de Proyectos (las dos editan el mismo circuito) |
| Piezas | `#/colegio/piezas/<id>` | Las mismas piezas del catálogo (`nivel: "ambos"`) con textos de Colegio |
| Para docentes | `#/colegio/docentes` | Uso en clase, ruta del docente, planificación por proyecto, compras, modo docente |
| Glosario | `#/colegio/glosario` | 27 palabras explicadas en pocas líneas |

Los diez proyectos: 1 Mi primer LED · 2 Semáforo · 3 Botón que manda · 4 Perilla de brillo ·
5 Luz que se enciende sola · 6 Melodía · 7 Brazo que gira · 8 Medidor de distancia ·
9 Alarma con clave · 10 Proyecto final: barrera (la idea de OBJ-01, en versión de Colegio).

Los cuatro **proyectos extra** (línea T, T2b), después de los diez y en cualquier orden:
COL-11 Lámpara de colores (LED RGB) · COL-12 Tira arcoíris (8 LED WS2812B) · COL-13 Ventilador con
velocidades (motor CC, TB6612FNG y portapilas) · COL-14 Puerta corrediza (paso a paso 28BYJ-48,
portapilas y HC-SR04). La lista de compras los muestra aparte. En un Uno real, COL-12 necesita la
librería Adafruit NeoPixel del Gestor de librerías; COL-14 usa Stepper, que ya viene con el IDE.

Colegio **no** muestra: la hoja de datos del chip (3D, registros), la teoría de los handbooks,
PCB/KiCad, el selector de framework, placas que no sean el Uno, el registro I²C detallado ni el
medidor de consumo avanzado.

## El banco (Etapa 28B)

Cada proyecto se arma en el **banco 3D** (`features/bench/`): el Uno y una protoboard de 830 a
escala real, las piezas de la 28A (`packs/bench`) y cables de punto a punto.

- **Lo que guarda:** la protoboard, dónde va cada pieza (el agujero de su primera patita y su giro,
  o un lugar en la mesa) y cada cable (`domain/bench/model.ts`). Los proyectos de Colegio lo
  guardan en el navegador (`firmlab-colegio-banco`); «Crea el tuyo», en el proyecto (esquema 4).
- **Una sola verdad:** los pines de las piezas siguen siendo lo que leen el netlist, el código y la
  simulación. Editar el banco recalcula esos pines (`applyBench`, `domain/bench/connect.ts`);
  cambiar un pin en las listas mueve solo esa pieza en el banco (`syncBench`).
- **Montaje guiado** (`domain/bench/guide.ts`): el banco automático cortado en pasos (primero los
  rieles, después cada pieza con su resistencia y sus cables). Un paso se cumple cuando el banco
  del alumno conecta lo mismo, en cualquier fila o riel equivalente.
- **Avisos** (`benchChecks`): LED sin resistencia, corto entre 5 V y GND, patita fuera de los
  agujeros, botón con sus dos lados en la misma fila (los pares internos vienen del modelo),
  patita sin conectar, pin de la placa libre; con el portapilas, su + unido a la placa, sus dos
  cables juntos, GND sin unir, y un motor alimentado desde un pin, desde 5V o sin energía. Cada aviso eléctrico explica qué pasaría en la
  realidad.
- **Vista 2D:** la misma protoboard desde arriba, en SVG, con las mismas acciones. Se activa sola
  sin WebGL o bajo 8 FPS durante unos segundos, y a mano con «Vista 2D».
- **Teclado:** «Conectar con el teclado» elige origen y destino de una lista; R rota, Supr borra,
  Ctrl+Z deshace. El color de cada cable se lee también al pasar el mouse.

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

## Alimentación en Colegio

El Arduino va siempre con el cable USB. Los **motores CC y paso a paso**, y solo ellos, van con un
**portapilas de 3 pilas AA (4,5 V) con interruptor**, y su GND se une al del Arduino. Nada de litio,
9 V, cargadores ni enchufes. **Solo el GND** se comparte: el positivo del portapilas nunca toca el
Arduino, ni en 5V, ni en VIN, ni en un pin. El servo pequeño sigue con el USB, sin carga.

La regla está escrita en un solo lugar de cada lado: los textos en `locales/*/colegio.json` (`power`,
con `features/colegio/power.ts`), y lo que dice, responde y bloquea el tutor en
`apps/api/firmlab_api/assistant/colegio_power.py`.

### El kit LiPo, solo si el docente lo permite

Apagado de fábrica: sin permiso, todo queda como arriba. Lo permite el servidor (`FIRMLAB_LIPO=si`,
[servidor.md](servidor.md)) o el docente en su navegador («Para docentes» → «El banco en clase»). El
ventilador (COL-13) ofrece entonces una variante con un pack de 1, 2 o 3 celdas. Las condiciones:

1. **La habilita el docente** o el servidor del curso.
2. **Dos límites:** el Arduino, sus señales y sus sensores, 5 V. El lado del motor, hasta 12,6 V (3S
   llena) y solo a través del driver. Si el positivo del pack toca el Arduino o el GND, «Probar» no parte.
3. **Montaje completo:** protección, fusible, interruptor y conector polarizado. Si falta uno, «Probar»
   no parte y dice cuál.
4. **El motor manda:** el PWM se limita a `V del motor / V del pack lleno`. Un motor de 6 V: 47 % con
   3S, 71 % con 2S. El programa de la variante lo hace, y el banco avisa si alguien quita el límite.
5. **Un adulto presente**, y solo ese adulto carga el pack. Nadie lo abre, lo suelda ni lo repara, tampoco
   el adulto: el tutor no puede decir «eso lo hace un adulto». Colegio no enseña a hacer nada de eso.
6. **El tutor** cambia solo con la configuración del servidor, nunca por lo que diga un alumno. Aun
   encendido bloquea la carga, la reparación, un pack dañado o sin protección, más de 12,6 V y los enchufes.

Los textos están en `colegio.json` (`lipo`), la lógica en `features/colegio/lipo.ts` y el programa en
`labs/COL-13/lipo/main.cpp`, compilado para cada pack en `fixtures/uno/lipo/`.

## PhD Radrigan en Colegio

En Colegio el tutor habla simple y cálido, nunca da la solución, solo trata temas del curso, no
pide ni guarda datos personales, sugiere hablar con un docente o un adulto de confianza ante temas
sensibles y nunca da instrucciones de red eléctrica, cargadores, litio, pilas de 9 V ni más de 5 V. Ver
[asistente.md](asistente.md).

## Para cambiar o agregar un proyecto

1. El sketch en `packs/firmware/arduino-uno-r3/labs/COL-xx/src/main.cpp` (Arduino puro, sin `#if`
   ni registros, `Serial.begin(9600)`), la solución en `solucion/main.cpp` y `lab.json` con
   `{"nivel": "colegio"}`.
2. `make uno-fixtures` para el `.hex`; la prueba `packages/sim-core/src/parts/colegio-labs.test.ts`.
3. Piezas, materiales y verificaciones de los pasos en `apps/web/src/content/colegio/projects.ts`.
4. Textos en `apps/web/src/locales/{es,en}/colegio.json` (`projects.COL-xx`) y la planificación en
   `docentes.json`. La prueba de contenido revisa que estén completos en los dos idiomas.
