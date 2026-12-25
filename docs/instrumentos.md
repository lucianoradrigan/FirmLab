# Instrumentos: diseño (Etapa 34)

Diseño del analizador lógico, el osciloscopio y el multímetro. **Nada de esto existe todavía en la página**: este
documento fija qué se puede medir de verdad, qué solo se puede dibujar y cuánto cuesta.

## Lo que hay hoy no alcanza para medir

La línea de tiempo (`packages/sim-core/src/timeline.ts`) guarda **estados de cada pin, no todos sus flancos**. Fue hecha
para dibujar LED y motores. Antes de llegar a ella, cada motor resume:

| Motor | Qué resume | Instante de cada cambio |
|---|---|---|
| avr8js (Uno) | En ventanas de 50 ms, un pin que sube dos veces o más queda como PWM: frecuencia y ciclo de trabajo. Se pierden los flancos | Ciclo de la CPU (62,5 ns) |
| QEMU (ESP32‑S3) | LEDC llega como PWM y RMT como color. Además, el runner deja pasar un cambio por pin cada 16 ms (`PinThrottle`) | Tiempo virtual, redondeado a 1 µs |
| Renode (NUCLEO) | Solo informa LD2 y los canales de TIM2, TIM3 y TIM4, y con el mismo límite de 16 ms | **Reloj del equipo**, no el simulado |
| Pyodide (Pi) | Informa lo que pide la biblioteca: nivel o PWM | Del programa; el PWM no tiene flancos |

Medido con los programas de los labs del Uno, 5 s simulados cada uno (Node 24, 2026-12-25):

| Lab | Flancos reales | Cambios que guarda la línea de tiempo |
|---|---|---|
| UNO‑01 (parpadeo) | 10 | 10 |
| COL‑08 | 32 | 32 |
| OBJ‑02 | 562 | 101 |
| SYS‑03 | 6401 | 15 |
| COL‑12 | 46 848 | 69 |
| OBJ‑03 | 96 000 | 2 |

Un analizador sobre esos datos mostraría bien un parpadeo e inventaría lo demás.

## Decisión: una captura aparte

- La línea de tiempo queda como está. Sigue sirviendo al banco y a la vuelta atrás.
- La captura se **arma** a pedido, con 8 pines como máximo. Sin armar, no cuesta nada.
- Guarda cada flanco: instante (`Float64`) y pin con nivel (`Uint8`), en arreglos planos que dan la vuelta.
- Lo que no cabe se cuenta y se muestra, igual que `dropped` hoy.
- El motor la manda por lotes con un mensaje nuevo, solo a la página que anuncia que lo entiende (`features`), así una
  web 0.28 no lo recibe. No pasa por `PinThrottle`.

### Memoria y velocidad

| | Bytes por cambio | Tope |
|---|---|---|
| Línea de tiempo, hoy | 54 (medido) | 4,4 MB con 20 pines llenos |
| Captura | 9 (medido) | 9 MB con un millón de flancos, entre todos los canales |

Con el lab de más flancos de la tabla (19 200 por segundo), un millón son 52 s. En el Uno, guardar los flancos no se notó: los
tiempos con y sin captura difieren en −3 a +6 %, dentro de lo que varía una corrida.

## Qué se ve de verdad y qué se dibuja

Cada canal lleva siempre uno de estos rótulos:

- **Medido:** el flanco ocurrió en el emulador, en ese instante.
- **Reconstruido:** el motor informa el byte o la configuración, y la forma se calcula con la norma.
- **Ilustrativo:** ayuda a entender, pero ningún número sale de ahí.

| Señal | Uno | ESP32‑S3 | NUCLEO | Raspberry Pi |
|---|---|---|---|---|
| GPIO | Medido | Medido, sin el límite del runner | Falta: hoy solo LD2, y sin tiempo simulado | Reconstruido |
| PWM y servo | Medido | Reconstruido (LEDC) | Reconstruido (TIM2 a TIM4) | Reconstruido |
| UART | Reconstruido | Reconstruido | Reconstruido | Reconstruido |
| I²C y SPI | Reconstruido | Reconstruido | Reconstruido | Reconstruido |
| WS2812 | Medido, si el programa mueve el pin | Reconstruido (RMT da el color) | No | No |
| Forma del flanco, ruido, rebote | Ilustrativo | Ilustrativo | Ilustrativo | Ilustrativo |

avr8js no mueve los pines al usar su UART: UNO‑02 imprime durante 5 s y no produce ningún flanco. Por eso, en esos buses, el
decodificador y el registro del motor parten del mismo dato, y que coincidan **no prueba** que el decodificador
funcione. La prueba útil es otra: flancos escritos a mano según la norma, y un programa del Uno que mueva el pin por software.

El promedio filtrado de un PWM se calcula con la R y la C que elija el alumno; se rotula como cálculo. Las entradas analógicas muestran
la tensión que puso la página, no la del pin de una placa.

**Multímetro.** Continuidad: sale del netlist del proyecto, y es exacta para ese dibujo. Tensión: solo en nodos de alimentación, pines con
nivel conocido y divisores de resistencias. Corriente: solo donde ya hay modelo de consumo. En el resto dice «no se simula».

## Orden

1. Captura en `AvrMachine.sample` (C5.2): es el único motor con todos los flancos y tiempo exacto.
2. Analizador sobre esa captura. El error se compara con el ciclo de la CPU.
3. QEMU: los cambios de GPIO sin el límite de 16 ms, solo con la captura armada.
4. Renode: primero hay que sellar cada cambio con su tiempo virtual. Hasta entonces, el analizador no se ofrece en la NUCLEO.
5. Decodificadores, CSV y VCD, sobre el mismo formato.
