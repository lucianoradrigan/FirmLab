# Registro de cambios

*English: [CHANGELOG.md](CHANGELOG.md).* Las versiones siguen [semver](https://semver.org/lang/es/);
`make release VERSION=x.y.z` arma los archivos de una versión en local (no publica nada).

## Sin publicar — Línea P: labs de PCB, potencia y KiCad visual

- **Instalar desde el código termina con FirmLab abierto:** `sh install.sh` (o `make start`) baja lo que falta, lo enciende en segundo plano y abre el navegador; antes se detenía en «Missing bin/…». `make stop` lo apaga.
- **Un modelo 3D que no llega lo dice:** el visor de la placa culpaba a WebGL aunque solo hubiera fallado la descarga (por ejemplo, con FirmLab apagado). Ahora dice qué revisar y trae un botón para reintentar.
- **Guía de uso en PDF** (`docs/guia-de-uso.pdf`): toda la plataforma explicada con capturas, dos ejemplos completos y qué hacer si algo falla. `make guia` la rehace.
- **Autoría y cómo citar** FirmLab, en el README.
- **Dos videos nuevos:** diseño de PCB, y del cableado al código con el tutor de IA.
- **Los sensores de un proyecto contestan en su dirección habitual:** un BME688 agregado con «Agregar y conectar» no respondía al simular en la ESP32-S3.
- **Los cuatro videos, grabados de nuevo** con la plataforma de hoy: el motor con PID, los tutoriales de KiCad, los circuitos de potencia, el control del tiempo, la explicación
  de una falla y la red de sensores. Los seis están en YouTube, y la portada y el README llevan a ellos.
- **«Volver arriba» ya no queda tapado** por el botón de PhD Radrigan. Y los proyectos ya no dicen que ningún emulador conecta dos placas: por UART, las compatibles se hablan.
- **La sobreoscilación de los labs de control ya no se vuelve absurda:** a los 10 s el panel perdía el comienzo del cambio y llegaba a marcar 339 %. Ahora lo recuerda hasta la consigna siguiente.
- **El tutor de Colegio ya no dice que un adulto abre, suelda o repara la LiPo:** el adulto solo la carga, y eso otro no lo hace nadie. Lo decía al advertir («nunca la
  repares tú mismo; eso lo hace un adulto»). Se corrigió su instrucción, y el filtro corta la frase si aparece igual,
  también si dice que se abre «con supervisión adulta».
- **El tutor de Colegio corta más frases sobre el pack:** llevar sus voltios a la placa o a otras pilas, o aplicárselos al propio pack. Su respuesta fija agrega
  «Nunca conectes un motor a un pin: usa siempre su driver».
- **Cortes que no se olvidan:** el bloque del BQ24074, si detuvo la carga por tiempo, lo dice hasta que desconectas el USB, y nunca «carga completa». En POT-06 y en el
  bloque de balance, con una celda sobre 4,25 V el programa detiene la carga en el cargador y solo una persona la reanuda, también después de un reinicio.
- **El MCP73831 de los circuitos es la versión 2ACI:** termina al 7,5 % de la corriente y recarga bajo el 96,5 % de 4,20 V (p. 26 de su hoja). El modelo, la ficha, POT-04
  y su kit usaban 5 % y 94 %, que son de otras versiones.
- **Los labs del Uno con reinicio por cuelgue apagan el vigilante al arrancar.** Sin eso, un chip sin cargador de arranque se reiniciaba sin fin. Una nota explica qué pasa con un
  cargador antiguo y cómo recuperar la placa. Probado en el simulador, con los dos cargadores de Arduino.
- **El ejemplo del BQ25895 carga siempre a 768 mA** y comprueba sus límites antes de permitir la carga. La celda se conecta después de «cargador: listo», con USB de 5 V.
  Colgado, a 9 V y 5 °C, daba 1,12 A en el simulador; ahora da 0,77 A. La celda acepta 0,81 A.
- **Un programa colgado ya no deja nada encendido:** los labs SYS del Uno que mueven motores, una bobina, un actuador o un calefactor usan su perro guardián; POT-07 nace
  con la carga cortada y recuerda el corte tras un reinicio; los ejemplos del BQ25895, el BQ25887 y el BQ76920 quedan dentro de los límites de la celda. El transistor de
  entrada del circuito de carga rápida ya no pasa su tensión de compuerta con 20 V. Probado en los simuladores, no en una placa.
- **La carga rápida nace apagada** (POT-05, POT-10 y el circuito de carga rápida): el BQ25895 cargaba a 2,048 A antes de que hablara el programa, y la celda
  acepta 1,625 A. Ahora una resistencia mantiene la carga apagada, también con el ESP32 sin energía, reiniciándose o colgado; el programa escribe los límites,
  los vuelve a leer y solo entonces la permite. Tres lecturas sin respuesta, o una escritura que falla, la apagan. Probado en el emulador, no en una placa.
- **Tutoriales de KiCad que se ven:** el esquemático jerárquico, una librería del proyecto con su QFN, el apilado, GND y
  retorno, vías térmicas, un cargador de batería, dos trazados de un convertidor buck, pull-ups y ESD de un conector I²C, enlaces
  serie, el filtro y el ruido de un ADC, un par USB, una línea de 50 Ω, DRC, la entrega a fábrica y el desafío final que los une muestran cada uno
  de sus pasos con la ventana real de KiCad 10 antes y después, lo que debes ver, el error típico, los menús en inglés y
  en español, un clip corto donde algo se mueve y el proyecto de ese paso para abrirlo en KiCad. El texto completo
  del handbook queda a un clic. Cada uno trae un video de 60 a 90 s armado con sus propios pasos. Al final, KiCad revisa tu placa (con el API) o lo hace una lista de control.
- **El handbook de PCB muestra el KiCad de verdad:** sus treinta espacios para capturas y el apéndice H traen ventanas reales de
  KiCad 10, con los proyectos de los tutoriales. Los dibujos del capítulo 17 que imitan KiCad lo dicen.
- **Una figura en cada sección larga del handbook de PCB:** veinticinco dibujos propios. Trece reemplazan figuras que la licencia no dejaba mostrar.
  La vista Web del handbook muestra ahora el pie de sus dibujos, con el mismo número que el libro.
- **El handbook de PCB en español:** sus 268 secciones, en la vista Web, con los menús de KiCad en los dos idiomas. Es una traducción
  hecha con IA que el autor todavía no revisa, y la página lo dice; el original en inglés está a un clic. El libro (PDF) sigue en inglés.
- **Un enlace opcional a ZiroEDA** (PCB, al final), un editor independiente que lleva KiCad al navegador: externo, necesita internet y no es
  oficial de KiCad. El curso no lo necesita.
- **Cinco mini ejercicios de trazado** (PCB › Mini ejercicios): acercar un capacitor a su pin, separar dos pistas, liberar la antena, elegir un
  ancho y rodear un corte del plano, con el mouse, el dedo o el teclado. Es un modelo simplificado: no reemplaza el DRC.
- **Encuentra la falla** (PCB › Encuentra la falla): los quince modos de falla y los ocho casos de diagnóstico del handbook, cada uno con una placa
  de KiCad que tiene la falla, una pregunta, la placa corregida y los dos proyectos. Solo una la encuentra el DRC.
- **Un visor de placas en la página:** acercar, ver el cobre de una cara, resaltar una red. Carga solo al abrirlo.
- **Una pieza como módulo o como chip suelto:** BMI270, BME688, BMM350, MCP3008 y el nuevo TMP102. Como chip, el
  proyecto agrega lo que pide su hoja de datos (desacoplo, pin de dirección, regulador…), cada cosa con su página;
  quita una y las comprobaciones dicen qué falla. El esquemático y el archivo de KiCad llevan los pines y la huella
  del encapsulado. El código es el mismo en las dos formas.
- **Nueve piezas más en el catálogo,** cada una con su hoja de datos, modelo 3D, código para las cuatro placas y
  «Pruébalo»: el sensor de ángulo AS5600, el PCA9685, el BMA530, la pantalla LCD por I²C, un motor con encoder, un
  NEMA 17 con su driver, un motor brushless con su ESC, un MOSFET de nivel lógico y un servo de bus. La pantalla OLED
  ahora dibuja y el DHT22 contesta, en «Pruébalo» y en los proyectos (la OLED también en el ESP32-S3). Todas las piezas
  del catálogo tienen modelo 3D propio.
- **El ESP32-S3-WROOM-1 suelto, con su circuito mínimo:** el módulo es una placa más, con sus 41 pads numerados y su
  modelo 3D, y corre los mismos proyectos que la DevKitC. En PCB › Circuitos eliges cada pieza a su alrededor
  (alimentación, EN, arranque, USB, pines y antena): un revisor dice qué falta y cita la regla de Espressif, y una
  simulación muestra cuándo sale del reset y si arranca tu programa o espera uno nuevo. El esquemático cambia con cada
  elección y se baja para KiCad con su lista de materiales, también el nodo completo con BME688 y BMI270 como chips.
- **Baterías y potencia, en ocho bloques** (Universidad, PCB › Circuitos › Potencia): leer la batería por ADC, carga segura,
  carga lineal y calor, carga rápida, balance, protección, carga inalámbrica y presupuesto de un nodo. Cada bloque calcula
  con las cifras de la hoja de datos, dibuja la curva celda por celda, muestra el esquemático que se baja para KiCad y trae
  un programa que compila para el ESP32-S3. Es diseño y simulación, pendiente de revisión docente: nada se probó en hardware.
- **Piezas › Energía y Periféricos (Universidad):** quince piezas de potencia, con su modelo 3D, las cifras de su hoja de datos y sus notas de seguridad: una celda 18650, su placa de protección, un conector USB-C, un receptor Qi, tres reguladores, tres cargadores lineales (MCP73831, TP4056, BQ24074), los cargadores BQ25895 y BQ25887, el monitor BQ76920, el medidor MAX17048 y el negociador STUSB4500. Las ocho con programa corren en el navegador, junto a una celda simulada cuyo tiempo va más rápido; las de I²C, también en el ESP32-S3 emulado.
- **Proyectos:** un proyecto puede tener celdas, una fuente USB y varios reguladores a la vez. El esquemático, el banco 3D y las revisiones dicen qué fuente alimenta qué, y avisan si un cargador no corresponde al número de celdas.
- **Gráficos:** los límites de una curva se nombran en su leyenda, donde ya no tapan la línea.
- **Corregido:** el programa de dos celdas ahora lee el aviso «balanceando» del propio chip; antes leía los interruptores manuales.
- **Una pista nueva, Módulo y potencia** (Universidad, ESP32-S3), con 14 labs: cuatro que van del WROOM-1 suelto a un nodo en
  KiCad (MOD-01 a 04) y diez de baterías y carga (POT-01 a 10). Cada programa corre en la ESP32-S3 emulada junto a una celda,
  un cargador o una base simulados, está también para ESP-IDF 5.5 y trae su esquemático, su archivo de KiCad y su lista de
  materiales. Los 13 labs de sistemas del Uno también tienen ahora su esquemático.
- **Un kit en 33 labs** (MOD, POT, SEN-01 a 06 y SYS-01 a 13): preguntas para antes de empezar, datos para analizar con gráfico
  y CSV, un programa con una falla escondida y lo que hace de verdad, plantilla de informe, rúbrica y notas para docentes. Los
  datos son simulados, calculados o ilustrativos, y lo dicen. Todo queda pendiente de revisión docente.
- **Doce piezas más para medir,** cada una con su hoja de datos, modelo 3D, código para las cuatro placas y «Pruébalo»: DS18B20,
  SHT31, BH1750, VL53L0X, ADS1115, DS3231, INA219, INA226, HX711 con celda de carga, MAX6675, un NTC y el ACS712. Las de I²C
  también contestan en la ESP32-S3 emulada. Un proyecto agrega el pull-up del DS18B20 y el divisor de una salida analógica de 5 V.
- **Once piezas más para sentir y mandar:** encoder rotativo, joystick, PIR, sensor de fuerza, final de carrera, interruptor Hall,
  TCRT5000, humedad de suelo, MQ-2, INMP441 y APDS-9960. Diez corren en «Pruébalo», con su rebote, su histéresis o sus curvas; el
  micrófono I²S no se simula y su ficha lo dice. El protoboard ahora pone el DS18B20 con su pull-up.
- **Siete piezas para mover:** DRV8833 y L298N con dos motores cada uno, un driver DRV8825 para paso a paso, un solenoide y
  una bomba pequeña con su MOSFET, un ventilador de 4 hilos y un amplificador I²S con su parlante. «Pruébalo» muestra los
  volts que se queda cada driver, cómo se calienta el solenoide, la bomba en seco y el tacómetro del ventilador; el amplificador no está simulado.
- **Ocho piezas para mostrar y comunicar:** la pantalla a color ILI9341, una matriz de 8 × 8 con MAX7219, cuatro dígitos con
  TM1637, el 74HC595 con 8 LED, el SN65HVD230 (CAN), el MAX485 (RS-485), la RFM95W (LoRa) y el NEO-6M (GPS). «Pruébalo» dibuja lo
  que manda el programa, le contesta como un termómetro Modbus, le da una posición o pone otro nodo LoRa en el aire; nada se
  envía por radio. El CAN no está simulado y su ficha lo dice.
- **Tres piezas más, con tabla y página de su hoja:** el sensor de pulso MAX30102, que encuentra los latidos de un dedo simulado y
  no da nivel de oxígeno (**no es un equipo médico**, y lo dice en su ficha, su programa y su seguridad); el driver TMC2209 para
  paso a paso, cuyos puentes no significan lo mismo que en el A4988; y el balanceador HY2213, uno por celda, con su
  circuito y una opción nueva en el lab de balance. MAX30102 y HY2213, solo en Universidad.
- **Las cifras de baterías, revisadas de nuevo con cada hoja abierta:** el BQ25887 simulado obedece su registro de temperatura (tal como viene, 20 % de
  la corriente bajo 10 °C y 4,0 V por celda sobre 45 °C), el lab POT-03 dice las temperaturas que dan sus límites (cerca de 9 y 11 °C), y las
  fichas citan la página correcta. Sigue pendiente de revisión docente.
- **Colegio:** el tutor también detiene a quien está por probar un motor directo en un pin.
- **Colegio:** el tutor lee cada respuesta junto con la pregunta y los turnos anteriores, también mientras se escribe: «Sí, puedes. Conéctalo directo
  al pin 6» se corta si se preguntó por un motor, una bomba, un servo o un pack.
- **Colegio:** el tutor ya no lee «12.6 V» como «6 V»: una respuesta que solo dice una tensión se muestra, con punto o con coma.
- **Colegio:** ante una batería o un pack hinchado, golpeado, mojado o caliente, el tutor responde siempre lo mismo, con o sin el kit: no lo toques
  ni lo cargues, aléjate y avisa a un adulto ahora.
- **BQ25895:** la ficha, el circuito y el lab POT-05 aclaran que 0 a 45 °C sale del ejemplo de la hoja y depende de las resistencias del NTC.
- **Una web más liviana:** sin los mapas de código pesa 36 MB menos, y nada de lo que ve el alumno cambia. `FIRMLAB_SOURCEMAPS=1` los repone.
- **El SPI del Uno corre en el emulador** (como maestro), con la biblioteca de Arduino.
- **Tu chip I²C** (Piezas → Crear tu chip I²C): escribe su tabla de registros en JSON, sin código, y el Uno y la ESP32-S3 simulados lo
  encuentran en su bus. La página dice qué falla en la tabla, mueve sus valores y escribe su programa. El explorador en el Uno no
  necesita servidor.
- **Doce librerías de Arduino para incluir** en un proyecto o un lab, en el Uno y la ESP32-S3: una lista fija, dentro de la imagen de
  compilación (`make images` la vuelve a construir). Cada una se probó contra los modelos de las piezas, menos la del BME280, que
  solo se compiló.
- Corregido: el DS18B20 simulado perdía su medida si el programa le hablaba antes de 750 ms; la librería DallasTemperature leía −127 °C.
- Un archivo de proyecto de más de 2 MB se rechaza al abrirlo.

## Sin publicar — línea T: tiempo, movimiento y comunicaciones

- **El tiempo de la simulación se controla:** pausa, de 0,1× a 4×, y volver atrás por lo registrado del
  último minuto, en el Uno, la ESP32‑S3 (QEMU), la NUCLEO (Renode) y la Raspberry Pi. Volver atrás
  muestra lo que pasó; no deshace el programa.
- **Los actuadores se mueven en 3D** según lo que hace el programa: motor CC con inercia, servo, relé,
  tira de LED, paso a paso y servo de giro continuo. Los proyectos de la ESP32 en Arduino‑ESP32 corren.
- **El monitor serie tiene velocidad.** Si no es la del programa sale basura, como en la mesa, y un
  aviso dice las dos velocidades. «La línea UART por dentro» muestra bits, muestras y errores.
- **Dos placas se hablan por UART** en Proyectos (Uno, Raspberry Pi, ESP32‑S3 y NUCLEO), con los cables cruzados de
  verdad y el desfase entre las dos simulaciones a la vista.
- **Radio con distancia** en los proyectos IoT: mapa, señal, pérdidas, colisiones, nodo oculto y un
  explorador con LoRa. Los enlaces de siempre no cambian.
- **La simulación dice qué falló** y con qué dato lo sabe: motor con STBY dormido, línea serie, señal
  débil, colisiones. El tutor parte de ese dato.
- **Colegio:** cuatro proyectos extra (COL‑11 a COL‑14) con portapilas de 3 AA para los motores, y un
  kit LiPo apagado de fábrica que solo el docente permite.
- **22 labs nuevos en Universidad:** los sistemas SYS‑01 a SYS‑13 (el último, un robot
  equilibrista), FOC‑01 (control de campo orientado), UNO‑06, UNO‑07, OBJ‑07, ST‑27, IOT‑10, IOT‑11,
  BUS‑01 y BUS‑02. El ESC (SYS‑07) y el brazo (SYS‑08) también corren en la ESP32‑S3 y la NUCLEO, el motor
  con encoder (SYS‑02) y el paso a paso (SYS‑03) en la ESP32‑S3, y el brazo además en la Raspberry Pi 5. Otros ocho labs quedan escritos paso a paso.
- **El lab de la microSD (SEN‑06) corre** en QEMU con una tarjeta virtual: el archivo que escribe se lee y
  se descarga, y sigue ahí al reiniciar la placa.
- **Piezas SPI:** en la NUCLEO, el lector RC522 avisa por su línea de interrupción (D2), y la pantalla
  ST7789 respeta el orden de color azul‑verde‑rojo.
- **ESP‑25 (UART con ESP‑IDF) compila:** la guía muestra su programa con la llamada equivocada corregida.
- **La NUCLEO corre en tiempo real:** con una sola CPU para Renode, los programas que esperan iban a poco más
  de media velocidad.
- **Hojas de datos abiertas y corregidas:** entre otras, el chip BMM350 admite como máximo 1,98 V en VDD (decía
  3,6 V), y las cifras del relé, la LDR y el zumbador ya salen de una hoja.
- **Seis labs paso a paso:** RPI‑23, RPI‑25, RPI‑26, RPI‑28, R1 y R2 se comprueban solos mientras avanzas. El RC522
  virtual ya corre su autoprueba, que R1 pide.
- **CAN en la NUCLEO:** STA‑07 corre en Renode con dos controladores FDCAN y un filtro, dentro de BUS‑02. El modelo
  entrega tramas enteras, sin arbitraje ni errores.
- **RS‑485 y CAN** con un simulador didáctico, rotulado «no emulado»: quién maneja el par y hasta cuándo;
  arbitraje, ACK, trama de error y el nodo que queda fuera del bus. Cada uno tiene su ficha de protocolo.
- **Sin servidor (Lite)** los labs del Uno corren su programa ya compilado.
- **Correcciones:** TCP entrega en orden y en BLE la pérdida atrasa; en el Uno, el I²C cuesta su tiempo,
  un pulso muy corto se ve y una entrada con pull‑up al aire lee 1.
- **El tutor de Colegio reconoce muchas más preguntas y respuestas peligrosas** sobre baterías, cargadores,
  red eléctrica y fusibles, dichas de cualquier forma. A cambio, puede cortar algunas respuestas correctas sobre el kit LiPo.
- **Las casillas conservan lo que escribes** con el computador ocupado, en las calculadoras de PCB y al buscar
  en Recursos, el atlas y los tutoriales: borrar 2,5 y escribir 5 podía dejar 2,55.
- **La cámara lenta de la NUCLEO mantiene su ritmo** aunque el computador esté ocupado.
- **`analogRead` funciona en la ESP32‑S3 emulada**, con un deslizador para el voltaje, en los labs y en Proyectos:
  antes el programa se quedaba en el arranque. Hay que reconstruir la imagen del emulador (`make images`).
- **Un archivo de avance que no cabe en el navegador no cambia nada**, y lo dice; antes se cargaba a medias.
- **Entrar y salir de los bancos 3D ya no gasta más memoria cada vez.**
- **En Lite, la guía ya no pregunta por servicios que no están:** la consola del navegador queda sin errores.

## 0.28.4 — 2026-12-23

Una portada que explica la plataforma, y los videos en YouTube.

- **La portada explica qué es FirmLab:** un diagrama del trabajo de firmware (escribes el código, lo
  conectas, lo pruebas y va a la placa real), con las herramientas de cada paso y lo que acompaña en
  todos; qué se puede hacer; los recursos con sus cifras, cada uno abre su página; y botones a
  Universidad y Colegio desde arriba, además de las tarjetas de cada sección.
- **Los videos se ven en YouTube** (subtítulos en el idioma de la página, sin cookies hasta que se
  reproducen). La página no pide nada a YouTube hasta que se aprieta play; sin conexión, o cuando se
  elige, se ve la copia que trae la plataforma.
- **El README** enlaza los cuatro videos en YouTube (con la copia MP4 al lado) y lleva arriba a la
  instalación en Windows, macOS y Linux.

## 0.28.3 — 2026-12-21

Videos de los labs de Universidad y piezas propias.

- **Cuatro videos nuevos de los labs de Universidad** (85 a 109 s), con la página en inglés, una voz
  que narra en inglés y subtítulos en inglés y español: una vista general de los labs, drivers y
  depuración en QEMU, sistemas de varias placas por MQTT, y la STM32 en Renode con la Raspberry Pi.
  Están en **1080p y a 30 cuadros por segundo**. Reemplazan a los ocho videos sin voz; «Para
  docentes» ya no enlaza videos.
- **`make videos`** narra con [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0),
  en tu equipo y sin internet. Graba a 1920×1080 y, si hay una tarjeta NVIDIA, dibuja el 3D en
  ella, a 60 cuadros por segundo ([tools/videos/README.md](tools/videos/README.md)).
- **Agregar una pieza propia** (`#/parts/new`, «Add a part» en Piezas): un sensor, actuador,
  pantalla o entrada, por GPIO, PWM, ADC, I²C o SPI. El formulario la revisa mientras se escribe y
  muestra cómo la conecta FirmLab en cada placa, con su esquemático. Se guarda en el servidor del
  curso (`/api/user-parts`, mismo permiso que las placas, `BOARDS_EDITORS`) o se descarga como
  `module.json` para `packs/components/`. Entra al catálogo y a los proyectos: se conecta, se revisa
  y se dibuja (esquemático, KiCad, 3D, lista de piezas); no se simula
  ([docs/agregar-una-pieza.md](docs/agregar-una-pieza.md)).

## 0.28.2 — 2026-12-19

Videos de demostración (Etapa 28.1, Parte B).

- **Ocho videos cortos** (57 a 89 s, sin voz, subtítulos en español e inglés): qué es FirmLab, el
  primer circuito de Colegio, el sensor y el servo, Para docentes, un lab guiado de Universidad,
  varios sensores por I²C y SPI con esquemático, 3D y KiCad, QEMU y los NACK del bus, y la hoja de
  datos en 3D. Están en la **portada** (se ven sin internet), en **Para docentes** (V2, V3 y V4) y
  en el README, con un fragmento animado de V1.
- **`make videos`** los vuelve a grabar desde la plataforma, con Playwright y ffmpeg en Docker; cada
  video es un guion en `tools/videos/guiones` ([tools/videos/README.md](tools/videos/README.md)).
- **El banco 3D ya no pasa a 2D sin motivo**: mover el puntero despacio sobre él dibujaba pocos
  cuadros por segundo y se tomaba por un equipo lento. Ahora cuenta cuánto espera cada cuadro.

## 0.28.1 — 2026-12-19

Pulido del banco, la portada y la instalación (Etapa 28.1, Parte A).

- **Avisos sin falsos positivos.** La resistencia del LED vale de cualquier lado (basta una en serie
  entre el pin y GND); la LDR, el potenciómetro, el botón y el zumbador pasivo valen dados vuelta.
  Aviso nuevo del **LED al revés**, con su «¿Qué pasaría en la realidad?». Solo el cortocircuito
  avisa al instante; los demás, al probar, al terminar un paso o tras 5 s sin tocar nada.
- **Ayudas para el alumno.** Las bandas de color de cada resistencia salen de su valor (3D y 2D) y
  la pista dice «220 Ω: rojo, rojo, café, dorado»; + y − en las patitas del LED y del zumbador
  activo. **Andamiaje**: los proyectos 1 y 2 empiezan armados, el 3 y el 4 con las piezas, del 5 en
  adelante vacíos; el docente lo cambia en «Para docentes». **«Siguiente paso»** pone una pieza o un
  cable por vez, con su explicación; «Ármalo por mí» se puede ocultar (modo docente o
  `FIRMLAB_ARMALO=no`). La resistencia del LED va directo al riel −: **un cable por LED** (el
  semáforo a mano pasa de 22 acciones a 16). Regla y distancia junto al objeto del sensor.
- **Con el dedo.** Todo lo que explica el puntero aparece también con un toque, en un globo que se
  cierra solo; un toque en el cajón pone la pieza donde está su fantasma; el botón y la perilla
  responden aunque haya agujeros libres bajo su cuerpo. Una pieza soltada sobre su fantasma queda
  donde él (girada como él); R funciona mientras se arrastra.
- **Portada** en `#/`: qué es FirmLab, las dos secciones con capturas reales, cómo funciona y los
  créditos. La elección se guarda; el logo vuelve a la portada; con la sección fija no hay portada.
- **README: cómo instalarla** paso a paso en Windows, macOS y Linux (Linux probado en Ubuntu 24.04
  con Lite).
- **Repositorio público más limpio**: las bitácoras y notas internas de `taller/` salen del repo y
  `check-public.sh` lo vigila. **Integración continua** en GitHub (marca, datos públicos, tipos,
  lint, pruebas y build de la web).

## 0.28.0 — 2026-12-19

Un solo circuito, dos presentaciones (Etapa 28B). El netlist sigue siendo la única fuente de
verdad; lo que cambia por sección es la vista principal.

- **Colegio: el banco 3D.** El Uno y una protoboard de 830 puntos a escala real sobre una mesa,
  el cajón de piezas a la izquierda, avisos y propiedades a la derecha. Las piezas calzan en la
  protoboard con una vista previa verde o roja, R las rota, un cable son dos clics (un tubo curvo
  con su punta en cada extremo, rojo para 5 V, negro para GND y otro color para las señales), las
  piezas se mueven con sus cables, Supr, deshacer y rehacer, «Ordenar» y las vistas Iso, Arriba,
  Frente y Ajustar. Al pasar por un agujero se marca toda su fila; por un cable o un pin, su red.
- **La simulación en el banco.** Los LEDs brillan con su pin (y su PWM), el servo gira a la
  velocidad de uno real, el zumbador tiembla mientras suena, y el alumno aprieta el botón, gira
  la perilla, pulsa el teclado y arrastra un objeto frente al sensor de ultrasonido. Los
  controles del panel siguen, sincronizados con el 3D.
- **Avisos junto a la pieza** («A este LED le falta una resistencia», un corto entre 5 V y GND,
  una patita fuera de los agujeros, un botón con las dos patitas en la misma fila, un pin de la
  placa sin conectar) con «¿Qué pasaría en la realidad?». **Montaje guiado** en los 10 proyectos
  de Colegio: cada paso muestra un fantasma y se cumple cuando el banco del alumno conecta lo
  mismo, en cualquier fila equivalente. «Crea el tuyo» parte con el banco vacío.
- **Universidad: el esquemático primero**, con «Así se verá armado» al lado: el banco automático
  del mismo circuito, más chico, con la selección sincronizada y un botón «Agrandar».
- **Vista 2D** del mismo banco desde arriba, con las mismas acciones: automática sin WebGL o bajo
  8 FPS, y a mano. El banco dibuja solo cuando algo cambia: COL-10 a 27 FPS con SwiftShader
  (básica), 8,5 en alta; quieto no dibuja.
- **Los modelos 3D de las piezas** (Etapa 28A): 22 modelos propios, MIT, hechos con scripts de
  Blender en el taller `firmlab-modelos` y comprobados contra un contrato (patitas, nodos que
  brillan, se mueven o muestran texto, la rejilla de la protoboard) por
  `tools/models/instalar-piezas.ts` (`packs/bench`).
- Los proyectos pasan al esquema 4: un `bench` opcional (protoboard, piezas y cables); los del
  esquema 3 abren sin cambios.

## 0.27.1 — 2026-12-19

La NUCLEO‑G474RE en Renode usa los mismos sensores y piezas que la ESP32 en QEMU (Etapa 27, Parte B).

- **STA‑04 corre.** Se colgaba en `Wire.begin()`: STM32duino cuenta sus microsegundos con el DWT y
  la plataforma no lo tenía. Ahora lee el BME688 con el driver del bloque, y el deslizador de la
  página cambia la lectura.
- **I²C de FirmLab en Renode** (`FirmLabI2C.cs`, MIT). Modela el controlador del G474 con el
  tiempo de bus de TIMINGR. Cada transacción va al servidor de dispositivos de sim-core, con el
  tiempo virtual de Renode. ST‑25 lee ahora 0x61, el ID del BME688 que pide su README.
- **SPI de FirmLab en Renode** (`FirmLabSPI.cs`, MIT): SPI1 con la ST7789, el RC522 y el MCP3008
  en el conector Arduino. Los CS son GPIO y cada flanco llega a la pieza.
- **Lab nuevo STA‑05:** los ocho canales de un MCP3008 por SPI, con deslizadores.
- **Comparativa con la placa:** STA‑04 alinea 228 de 244 transacciones con la placa, y las esperas
  que dependen del sensor dan «bueno». Sin esperas falla igual que la placa
  (`docs/fidelidad.md`).

## 0.27.0 — 2026-12-18

El firmware entero de la ESP32‑S3 corre en QEMU con sus sensores I²C y sus piezas SPI. Los modelos
de sim-core son la única fuente de verdad: los mismos de WebAssembly y del Uno.

- **Servidor de dispositivos.** QEMU modela solo el controlador del bus. Cada transacción va, con
  el tiempo virtual del emulador, a un proceso Node que corre los modelos de sim-core. Con
  `-icount` dos corridas dan el mismo registro, y el servidor marca el ritmo del tiempo real.
- **I²C en QEMU.** I2C0 e I2C1 con su lista de comandos, FIFOs, NACK y tiempo de bus.
  - SEN‑01…05 corren con su firmware entero si eliges «QEMU» en el panel, y ESPA‑04 lee el BME688
    con Wire.
  - El registro I²C y el interruptor de tiempos funcionan igual que en WebAssembly.
  - La comparativa de tres vías (placa, WebAssembly, QEMU) está en `docs/fidelidad.md`. Sin las
    esperas del driver, QEMU falla igual que la placa: el BMI270 da NACK y el BME688 lee −130 °C.
- **SPI en QEMU.** GPSPI2 y GPSPI3 por la CPU, con CS por hardware o por GPIO. El DMA no está
  modelado.
  - **Pantalla ST7789**: lo que dibuja el firmware aparece en un lienzo (03‑display, 03b y el
    track RFID).
  - **Lector RC522** con tres tarjetas virtuales (UID inventados): R1…R8 las leen, autentican y
    escriben, y la IRQ llega a GPIO13.
  - **MCP3008** con ocho deslizadores.
  - El panel muestra el registro SPI.
- **Catálogo y montajes.** RC522 y MCP3008 entran al catálogo con sus citas y avisos de seguridad.
  R1 y RPI‑22 tienen montaje.
- **Runner.** Los labs con librerías (la pantalla, el RFID) compilan: `make esp-labs-deps` las baja
  una vez y el runner copia las del lab a cada trabajo.



Conectar varios dispositivos es rápido, guiado y difícil de hacer mal, y el esquemático se lee
como la hoja de KiCad de un ingeniero.

- **Un netlist como única fuente de verdad.** El proyecto guarda placas, enlaces y piezas con sus
  pines y opciones. El diagrama, el esquemático, el 3D, la lista de piezas, las comprobaciones y
  el código salen de ese netlist. Las vistas guardan solo dónde está cada bloque. Los proyectos
  guardados y los `.firmlab.json` se migran (esquema 3).
- **Conectar por bus.** «Agregar y conectar» cablea una pieza con un clic:
  - I²C y SPI comparten sus líneas, y cada dispositivo SPI recibe su propio CS;
  - el UART va cruzado (TX→RX);
  - las piezas de GPIO van a pines libres.
  Cada pin dice por qué sirve o no. Hay plantillas para un sensor I²C, una pantalla SPI, un botón y
  un LED. Las pull-ups, la resistencia del LED, los divisores y los adaptadores de nivel se agregan
  como componentes reales. Cada aviso que tiene arreglo trae el botón «Arreglar». La tarea de
  referencia (tres dispositivos en una ESP32-S3) tomaba 26 acciones; ahora toma 10, o 6 con
  plantillas, y termina sin errores.
- **Un esquemático de verdad.**
  - Símbolos propios: la MCU con los pines agrupados, el cabezal de 40 pines de la Pi, los
    sensores con los nombres de pin de su hoja de datos y los pasivos.
  - Símbolos de alimentación y GND, etiquetas de red con nombres como en KiCad, y cables cortos y
    ortogonales sobre una rejilla de 1,27 mm.
  - Un bloque por dispositivo, con su dirección I²C o su CS, y un rótulo.
  - La disposición es determinista. Su calidad se prueba: sin solapes, sin cruces, nada fuera de
    la rejilla, y la conectividad del dibujo igual al netlist.
  - Exporta SVG, PDF A4, `.net` y `.kicad_sch`. `kicad-cli sch erc` no encuentra errores en 22 de
    22 hojas (`make schematic-check`).
- **Edición.**
  - Un bloque se mueve arrastrándolo o con las flechas. «Ordenar» vuelve a la disposición
    automática.
  - Deshacer y rehacer (Ctrl+Z, Ctrl+Mayús+Z) cubren todo cambio del proyecto.
  - Una pieza o una red elegida en una vista se marca en las demás; «Código» lista las líneas que
    usan sus pines.
  - Al pasar el mouse por una red se ven sus pines y su voltaje.
- **Los labs usan el mismo motor.**
  - 33 labs declaran su montaje: SEN, OBJ, COL, las guías de varias placas y otros. Su sección
    «Conexión» muestra el diagrama, el esquemático y la lista de piezas, con «Abrir como
    proyecto».
  - Los labs que aún no tienen montaje están en `docs/proyectos.md`.
- **Colegio:**
  - cada pieza que se agrega en «Crea el tuyo» se conecta sola a un pin simple del Uno;
  - lo que cuida el circuito se dice en simple;
  - «Ver esquema», opcional, explica cada símbolo sin jerga.
- Correcciones:
  - el Uno ya no ofrece NC, IOREF ni AREF como pines, y sus piezas van a 5 V;
  - los sensores de la IM-V2 usan su propio bus I²C (GPIO42/GPIO2).
- Guía nueva: [`docs/proyectos.md`](docs/proyectos.md).

## 0.25.0 — sin publicar

Modelos 3D mejores del Arduino Uno y de la Raspberry Pi Zero 2 W, y un camino de vuelta en cada
página de detalle.

- **«← Todas las placas»** arriba de cada placa, con la miga «Placas › Arduino Uno R3». La misma
  barra está en las páginas de una pieza, de los modelos de un sensor y de los proyectos, piezas y
  planes de Colegio. Es un enlace: funciona igual si la página se abrió desde un enlace compartido;
  el botón Atrás del navegador sigue volviendo a la galería.
- **El Arduino Uno R3 desde el diseño de Arduino.** Arduino no publica un STEP del Uno, pero sí la
  placa (Eagle, CC BY‑SA 4.0). KiCad 10 la importa y pone a cada huella el modelo de la librería 3D
  oficial de KiCad que calza con sus pads; el USB‑B, que la librería no tiene, lo dibuja el curso.
  El modelo muestra la placa real: cada pieza, la serigrafía y el turquesa de la marca. Es
  **CC BY‑SA 4.0**, con su aviso al lado (`LICENSE-board-model.txt`); FirmLab sigue siendo MIT.
  `tools/board3d/uno-oficial.sh` lo rehace.
- **La Raspberry Pi Zero 2 W con modelo propio (MIT)**, hecho en Blender con el plano mecánico y la
  hoja de test pads oficiales: el RP3A0, el blindaje inalámbrico, mini‑HDMI, los dos micro‑USB,
  microSD, el conector de cámara, el header de 40 pines sin soldar, el LED, los pasivos y los test
  pads.
- Los dos tienen versión liviana para la calidad 3D básica, y las imágenes de la página de placas
  salen de los modelos nuevos. La bajada al ATmega328P y al RP3A0 en la hoja de datos, la vista 3D
  de Proyectos, Colegio y el comparador funcionan sobre ellos sin cambios.
- Un kit de placa puede nombrar el archivo de licencia de su modelo (`model.notice`).

## 0.24.0 — sin publicar

Dos secciones: Universidad, el curso como estaba, y Colegio, para estudiantes de 14 a 18 años, solo
con el Arduino Uno y el lenguaje Arduino.

- **Dos pestañas, Universidad y Colegio,** en todas las páginas. La primera visita pregunta cuál;
  quien ya tenía avance entra directo a Universidad. Un curso puede fijar la sección:
  `FIRMLAB_SECCION=colegio` en el servidor, `firmlab start --seccion colegio` en un notebook. Las
  páginas, direcciones y pruebas de Universidad no cambian.
- **Colegio** (`#/colegio`): un panel con cuatro tarjetas, diez proyectos desde un primer LED hasta
  una barrera de estacionamiento (qué vas a construir en dibujo y en 3D, materiales, armado con
  notas de seguridad, el Uno simulado con pasos guiados que se marcan solos, qué aprendiste y un
  desafío extra), «Crea el tuyo» con el Uno y las piezas de Colegio, las piezas explicadas simple y
  un glosario. Todo funciona con el perfil Lite y sin red: cada proyecto trae su firmware
  compilado. Librerías `Servo` y `Keypad` propias para el Uno en PlatformIO.
- **Para docentes** (`#/colegio/docentes`): cómo usarlo en clase sin Internet ni Docker, fijar la
  sección, mover el avance, una ruta de 2 h 30, la planificación de cada proyecto (objetivos, 45 y
  90 minutos, preguntas, rúbrica, errores frecuentes), la lista de compras por grupo con piezas
  genéricas y un espacio para el currículo que completa el equipo del curso. El **modo docente**
  muestra las soluciones de los desafíos: un interruptor con advertencia en Lite, los grupos
  docentes del login en un servidor (`FIRMLAB_DOCENTES`). Las esconde, no las protege (están en el
  repositorio público).
- **PhD Radrigan en Colegio:** simple y cálido, siempre en modo tutor, nunca una solución ni código,
  solo temas del curso. Pedir la solución, la red eléctrica, LiPo o más de 5 V, datos personales o
  un tema sensible recibe una respuesta fija, en código, sin el modelo; busca solo en el contenido
  de Colegio. `make assistant-eval-colegio` (26 casos).
- Sin cuentas ni datos personales en Colegio: el avance queda en el navegador.

## 0.23.0 — sin publicar

Piezas que se pueden tomar con la mano: nueve con ficha y modelo propios, en Proyectos con sus
comprobaciones eléctricas, y seis labs armados alrededor de un objeto reconocible.

- **Piezas:** servo, HC‑SR04, teclado 4×4, tira WS2812B, motor CC con su driver, LDR, zumbadores
  activo y pasivo, y relé, cada una con qué es, cómo conectarla a cada placa (el divisor cuando una
  salida de 5 V llega a lógica de 3,3 V), código en cada framework, datos con citas y notas de
  seguridad, y «Pruébalo» en el emulador del Uno. La ficha lista los labs que usan la pieza.
- **Modelos de pieza** en `sim-core`: ángulo del servo, velocidad y corriente del motor, clic del
  relé, tono del zumbador, curva de la LDR; el eco del HC‑SR04, la matriz del teclado y el
  decodificador de la tira le responden a la CPU dentro de avr8js.
- **Proyectos** comprueban las piezas nuevas: el divisor que falta (y lo dibujan en el
  esquemático), un servo o un motor alimentado desde un pin, la corriente de una tira, una entrada
  activa en bajo; el código generado las maneja en cada framework.
- **ESP‑NOW:** un enlace entre dos ESP32 sin router, con canal, MAC ficticia (`02:00:00:00:00:0N`),
  par o difusión, el límite de 250 bytes y el *send callback*; el bloque `firmlab-espnow`
  (ESP‑IDF 5.5.5), ESPA‑06 en Arduino‑ESP32, el lab IOT‑09 y una guía «Par ESP‑NOW» en Proyectos.
- **Labs‑proyecto OBJ‑01…06:** barrera de estacionamiento, radar de barrido (con vista de radar),
  lámpara de ambiente, cerradura con clave, seguidor de luz y alarma de puerta (con aviso por la
  red). Guiados en el Uno con comprobación por la consola; un `main.cpp` por lab que también compila
  para Arduino‑ESP32 (DevKitC‑1, IM‑V2) y STM32duino. La alarma en la IM‑V2 usa BOOT, el relé de la
  placa y su LED activo en bajo.
- La matriz de paridad suma siete temas (ESP‑NOW y los seis labs); `make variants` compila también
  el pack del Uno.
- **Simulación:** un PWM lento también se informa cuando su pulso cambia más de 20 µs, así se ve un
  servo que avanza 10° (antes solo contaba un cambio de ciclo útil mayor que 0,004, ≈ 14° a 50 Hz).

## 0.22.0 — sin publicar

Un tema, varios frameworks: cada lección dice en qué framework está escrita y muestra el mismo tema
en el otro framework de la placa, cuando lo hay.

- **Matriz de paridad de frameworks** (`docs/paridad-frameworks.md`, `packs/firmware/variants.json`):
  ocho temas × seis frameworks (Arduino AVR, Arduino‑ESP32, ESP‑IDF, STM32duino, HAL de STM32 y
  Python en la Pi). Cada celda lleva su lab, toolchain, estado y emulador, y el documento suma los
  riesgos de 3,3 V / 5 V, ADC, timers y pines. Un test mantiene la tabla igual a los datos.
- **Labs nuevos:** ESPA‑01…05 en Arduino‑ESP32 3.3.12 para la DevKitC y la IM‑V2 (parpadeo, ADC y
  PWM, serie, BME688 con el driver de la biblioteca de bloques, Wi‑Fi y MQTT) y STA‑01…04 en
  STM32duino para la NUCLEO‑G474RE (parpadeo, ADC y PWM, serie, BME688). `make variants` los compila
  todos; el runner los compila y los corre (QEMU, Renode).
- **Selector de framework** en el encabezado de la lección: primero el framework propio; otro
  muestra su estado, voltaje lógico y toolchain, y se abre en el emulador o enlaza a su lección. La
  elección se recuerda por tema.
- **Proyectos → Código** puede escribir Arduino‑ESP32 para una placa ESP32‑S3 y STM32duino para la
  NUCLEO, con un `platformio.ini` fijado a los mismos toolchains.
- **Renode** responde la bandera de listo del HSI48, así que el reloj de STM32duino arranca; la
  consola de STM32duino va en USART2 (PA2/PA3), como con la HAL.
- `make handbook-idf` compila los labs ESP‑IDF del handbook ESP‑21…26 con ESP‑IDF 5.5.5. ESP‑25 no
  compila (llama a `uart_set_pin` con 7 argumentos; recibe 5) y queda marcado.
- El proyecto de ejemplo de la IM‑V2 pone su BME688 en 0x76, la dirección de la placa.

## 0.21.0 — sin publicar

La simulación se contrasta con la IM-V2 en el banco, y los sensores en reposo se juzgan con su hoja de datos.

- **Sensores en reposo (D2.1):** el modelo de ruido de un sensor quieto se juzga con el mayor entre el
  10 % de la dispersión medida y la resolución de la hoja de datos, citada en cada módulo. Los modelos
  del BMI270 pasan de «pobre» a «bueno»; los del BMM350 y el BME688 siguen «pobre».
- **Validado en la IM-V2:** las esperas de I²C duran al menos lo pedido (un tick más, como exige
  FreeRTOS), un dispositivo cuya primera transferencia falla sale de la tabla del bus, el motor
  WebAssembly espera al borde real del tick y cuenta el costo del driver de ESP-IDF, y el BMM350 espera
  a su unidad de energía. La carga de configuración del BMI270 dura lo mismo que en la placa (dentro del 1 %).
- **El BMA530 de la IM-V2** responde en el bus simulado con su identidad.
- **Proyectos → Código** usa los LED de la placa: en la IM-V2 el LED RGB (activo en bajo) se enciende
  azul al partir y parpadea verde mientras corre.
- **Calidad 3D mínima:** si aun la luz básica dibuja a menos de 5 cuadros por segundo, el explorador
  muestra la imagen de la placa con los mismos puntos, tarjetas y resaltado, y un botón para volver al 3D.
- Se quitó la copia sin uso de la web original de ESP32 Labs (el crédito y la licencia se quedan); el
  repositorio pesa menos.

## 0.20.0 — sin publicar

Los proyectos quedan completos: el código de cada placa, un esquemático y el montaje en 3D.

- **Proyectos → Código:** el programa completo de cada placa del proyecto, listo para compilar:
  ESP-IDF para la ESP32-S3 y la IM-V2, Arduino para el Uno, STM32 HAL para la NUCLEO y Python
  (gpiozero, smbus2) para las Raspberry Pi, con los drivers de los sensores, los pines y los
  enlaces IoT que declara el proyecto. Un zip por placa o del proyecto entero, un LEEME por placa,
  las diferencias con lo que tenías y la compilación en el servidor donde se puede.
- **Proyectos → Esquemático:** el esquemático eléctrico sale del cableado (resistencias en serie,
  pull-ups del I²C, redes de alimentación) y se exporta en SVG, PDF y KiCad (`.kicad_sch` y `.net`,
  comprobado con el ERC de KiCad 10). Durante la simulación cada red muestra su nivel, su PWM o el
  tráfico del bus.
- **Proyectos → 3D:** el montaje en 3D: los modelos de las placas, cada pieza como un módulo y un
  cable por señal del color de su bus. En la simulación el LED se enciende, el relé cambia y un
  pulso recorre el cable con tráfico (sin pulsos con movimiento reducido). Diagrama, esquemático,
  3D y código comparten la pieza elegida. Un equipo que dibuja 3D por software ve el diagrama, con
  un botón para la 3D.
- **Modelos 3D livianos** de la IM-V2 y la Raspberry Pi 5 para la calidad 3D básica: las mismas
  piezas en los mismos lugares, varias veces más rápidos al dibujar por software.
- **Asistente de modelos de sensor:** los modelos de ruido y las reproducciones se juzgan con la
  misma regla que los modelos del repositorio (D2).
- La nota de licencia del modelo de la Pi 5 y el parche de QEMU dicen ahora «FirmLab contributors».

## 0.19.0 — sin publicar

Una sola versión consolidada: todo lo hecho desde la 0.18.0, los modelos 3D nuevos y un ajuste de
calidad 3D.

- **Modelos 3D nuevos** de la IM-V2, el Arduino Uno R3, la Raspberry Pi Zero 2 W y la Raspberry
  Pi 5: máscara del color de cada placa con un barniz suave, pads de oro o estaño, blindajes y
  conectores metálicos, plásticos mate y sombras de contacto horneadas. Ninguna pieza se movió:
  los puntos del explorador, el resaltado de piezas y las etiquetas funcionan como antes. La Pi 5
  conserva su licencia MIT, con una nota de lo que se cambió.
- **ESP32-S3 DevKitC-1 y NUCLEO-G474RE** siguen dibujadas en código (contornos de tinta, las ondas
  de la antena, el color de la placa según el tema), ahora con los mismos materiales que las otras
  cuatro.
- **Ajustes → Calidad 3D: automática / alta / básica.** Alta ilumina los modelos de archivo con una
  luz de estudio (un ambiente de habitación y tone mapping neutro); básica es la luz de siempre.
  Automática elige básica si el computador dibuja el 3D por software o tiene pocos recursos, y baja
  a básica por el resto de la sesión si un modelo gira bajo 24 cuadros por segundo. Se guarda con
  las demás preferencias, así que viaja en el archivo de avance.
- **Consumo:** calculadora de consumo y comparador de placas en Placas (abre un resumen de las
  diferencias en otra ventana), y un medidor de consumo estimado en el emulador del Uno (el chip
  ahora duerme de verdad con `SLEEP` y el watchdog lo despierta) y de los labs de sensores de la
  ESP32-S3 (light-sleep o despierto durante `vTaskDelay`, y los modos de los sensores según los
  configura el firmware).
- **Hoja de datos:** el consumo a la vista y una página de sensores (BMI270, BME688, BMM350,
  MPU-6050), también en el menú de Placas después de los microcontroladores.
- **Labs:** la placa en 3D junto a la cabecera del lab.
- **Visor 3D:** la IM-V2 ya no se traba al girarla.
- **Instalador:** con Docker se instala todo, el tutor incluido.
- **Acerca de** muestra la versión.

## 0.18.0 — sin publicar

Tiempos reales: los sensores tardan lo que se midió en una placa real.

- **Tiempos reales:** BME688, BMI270 y BMM350 tardan lo que se midió en una IM-V2 de
  InertialMetrics:
  - un chip recién reiniciado no responde (NACK);
  - una medición está lista solo después de su duración;
  - el dato listo se borra al leerlo;
  - cada transacción I²C cuesta su tiempo en el bus.

  Un driver que no espera falla como en la placa. El modo ideal (todo al instante) sigue disponible
  para comparar.
- **Los tres motores del navegador:**
  - en WebAssembly, `vTaskDelay`, `esp_rom_delay_us` y `esp_timer_get_time` usan el reloj simulado;
  - en el Uno, el reloj son los ciclos de la CPU;
  - en la Pi, `time.monotonic()` es simulado y un NACK da `OSError 121`.
- **Registro de transacciones I²C** en los labs con sensores: tiempo simulado, dirección,
  lectura o escritura, registro, ACK/NACK y bytes, con filtro por dispositivo. PhD Radrigan ve las
  últimas transacciones.
- **Labs SEN‑01…05 y RPI‑BME:** un paso nuevo enseña a esperar el dato listo. Su comprobación
  automática pide los tiempos reales.
- **NumPy en la Pi del navegador:** RPI‑26 corre. NumPy (unos 3 MB) se descarga solo cuando un
  programa lo importa, desde la misma guía, sin internet.
- **Contrato con el banco v2:** formato de calibración, criterio de veredicto, tiempos medidos y
  licencia CC‑BY‑4.0 de los datos medidos ([docs/fidelidad.md](docs/fidelidad.md)).
- **Pruebas:** la suite web ya no se cuelga sin JSPI y avisa qué archivo se colgó.

## 0.17.0 — sin publicar

Modelos de sensor y los drivers de la ESP32 en tu navegador.

- **Modelos de sensor:** el sensor de un lab puede alimentarse con un modelo en vez del
  deslizador: una captura repetida, el ruido y la deriva medidos, la respuesta medida a un evento o
  una tabla medida. Cada modelo muestra de dónde sale y su veredicto; también los usan los nodos
  IoT y los pasos guiados.
- **Tu propio modelo:** `#/sensors/<sensor>` ajusta un modelo desde un CSV en el navegador, lo
  comprueba con una parte separada de la captura, lo guarda en tu archivo de avance y lo exporta en
  el formato de entrega del banco. Rechaza lo que parezca una dirección MAC o IP o un correo.
- **ESP32 en el navegador:** SEN‑01…05 corren los drivers de los bloques y tu `main.c`
  compilados a WebAssembly contra los modelos de los sensores; el código editado lo compila el
  runner.
- **Placas en 3D:** imágenes de la portada regeneradas; la auditoría de modelos está al día.

## 0.16.0 — sin publicar

Sensores e IoT: una biblioteca de bloques reutilizables, dos temas nuevos de labs guiados y
proyectos IoT cuya red corre en tu navegador.

- **Biblioteca de bloques** (`packs/blocks`): código chico y comentado para sensores (BME688,
  BMI270, BMM350, FXL6408, microSD) y redes (Wi‑Fi, MQTT, UDP, TCP, configuración por BLE,
  telemetría en protobuf, deep sleep), con sus contrapartes en Python para la Raspberry Pi y un
  Mosquitto listo. Todo bloque en C compila para la ESP32‑S3; los drivers se comprueban contra
  modelos de los sensores en el navegador.
- Tema **Sensores**: escaneo I²C, BME688, BMI270, brújula BMM350, chip select por un expansor de
  E/S y registro en microSD. En la Pi, RPI‑BME lee el BME688 en el navegador y se comprueba solo.
- Tema **IoT**: Wi‑Fi que se reconecta, MQTT, protobuf contra JSON, UDP contra TCP, configuración
  por BLE, cambios en caliente con versión y acuse, deep sleep y una red de sensores.
- **Proyectos IoT:** nodos (sensor, gateway, broker) y enlaces con su tópico, QoS, retain, puerto
  o UUID BLE, comprobados antes de correr; una red simulada con pérdida, latencia y caídas, un
  registro de mensajes y un gráfico de telemetría; la guía «Red de sensores» te arma una. Los
  proyectos anteriores se migran sin perder nada.
- **Protocolos de comunicación** (`packs/protocols`): una ficha por protocolo que hablan los
  bloques (I²C, SPI, Wi‑Fi, BLE, UDP, TCP, MQTT, protobuf, JSON, CSV), con sus datos y la norma
  de donde salen, lo que hay que entender, los errores típicos, y los labs y bloques que lo usan.
  Están en Labs, debajo de los sensores del catálogo, y cada enlace de un proyecto IoT lleva a la
  suya.

## 0.15.0 — sin publicar

La Hoja de datos parte de tu placa, Diseño de PCB tiene portada y colores por tema, y la Pi del
navegador explica lo que no puede hacer.

- **Hoja de datos:** el descenso 3D empieza en la placa activa y apunta a su chip; al cambiar de
  placa se rehace (también el die y la escena de bus). Sin WebGL se ve la imagen de tu placa.
- **Diseño de PCB:** portada nueva con el shield de referencia en 3D, «Tu ruta» por los seis temas
  con tu avance, «Sigue donde quedaste» y las cuatro herramientas; la biblioteca de tutoriales en
  su propia página, con filtros de color que quedan en la URL (Atrás funciona). Cada tema tiene
  color, ícono y nombre, con contraste AA y distinguibles con daltonismo.
- **El descenso de la Hoja de datos** se reproduce solo, con sus propios controles (ya no hay que
  bajar por la página), y cada capa muestra lo que distingue a cada chip: sus cifras, su
  encapsulado y los bloques del die por familia.
- **Calculadoras:** veredicto bien / cuidado / mal con ícono y texto; **revisión ERC/DRC**
  agrupada por severidad con un resumen («3 errores, 5 avisos»).
- **Raspberry Pi:** RPI-24, RPI-26, RPI-27 y el gateway CAN dicen por qué no corren en el
  navegador. En Safari (sin JSPI) se puede leer y editar el código, con un aviso. Detener termina
  el programa como Ctrl+C (corren `finally` y `except KeyboardInterrupt`) y Firefox ya no muestra
  un error en la consola.

## 0.14.0 — sin publicar

La Raspberry Pi corre en el navegador, la hoja de datos es pareja en las cinco placas y la guía
queda en inglés y español.

- **PhD Radrigan** con su dibujo nuevo, sin círculo, animado con la interacción (234 KB en la
  web).
- **Laboratorios** en tres páginas: una entrada que dice qué hay (calculado desde los packs),
  Guiados y Proyectos.
- **Raspberry Pi en el navegador:** Python real (Pyodide) con gpiozero simulado, `smbus2` y
  `spidev`; RPI-21, 22, 23, 25 y 28 corren sin servidor y sin red, con botón, deslizadores de
  sensores y Detener. El MPU-6050 del Uno también tiene deslizador.
- **Hoja de datos pareja:** cada chip baja desde su placa en 3D hasta su encapsulado (DIP-28,
  LQFP64, BGA, SiP) y su die; escena de bus en todos los bloques; pines completos de las Pi;
  «Cómo arranca» (BOOT0, BOOTRST, EEPROM de la Pi 5); memoria, relojes y energía de las Pi, con
  citas o «sin documentación pública».
- **Idiomas:** inglés y español. Quien había elegido otro idioma vuelve en inglés. El sitio pesa
  15 MB menos.
- **NUCLEO:** botones, LD2 y el MCU donde los dibuja el manual (MB1367 rev. D); el aviso del
  puerto COM virtual, corregido (PA2/PA3, LPUART1 o USART2).
- El correo de contacto del handbook de PCB se reemplaza por la página de issues del proyecto.

## 0.13.0 — sin publicar

La plataforma pasa a llamarse **FirmLab**: laboratorios paso a paso, proyectos de varias placas,
hoja de datos para cada placa y un tutor que reacciona.

- **Nombre nuevo:** FirmLab, con su lema «Aprende firmware haciendo». El avance, las
  instalaciones y las variables `EMBEDDED_IA_*` del nombre anterior siguen funcionando.
- **Ajustes** es un engranaje en la barra superior; la sección **Placas** muestra la imagen 3D
  de cada placa.
- **Laboratorios → Guiados:** cada lab paso a paso: objetivo, qué hacer, qué deberías ver, cómo
  se comprueba (en el Uno, la salida serie del emulador da el paso por bueno solo), pistas de PhD
  Radrigan una a una y por qué funciona. Escritos completos: UNO-01, el primer lab de la
  ESP32-S3, ST-21 y RPI-21.
- **Laboratorios → Proyectos:** varias placas, piezas de un catálogo (`packs/components`),
  enlaces con sus cables, comprobaciones del cableado (pin equivocado, pin repetido, direcciones
  I²C que chocan, 5 V hacia 3,3 V), el mapa de pines de cada placa como código, un diagrama SVG,
  exportar e importar `.firmlab.json` y qué se puede simular. El tutor ve el proyecto.
- **Matriz de simulación** por placa y pieza ([docs/emulacion.md](docs/emulacion.md)); el
  emulador del Uno suma I²C (TWI) con un modelo del MPU-6050; cada placa dice dónde corre.
- **Hoja de datos** del ATmega328P, el STM32G474, el BCM2712 (con el RP1 detrás del conector de
  la Pi 5) y el RP3A0, cada dato citado de su documento oficial. El die dice «Esquema, no a
  escala».
- **PhD Radrigan** cobra vida: reposo, escucha, piensa, habla, contento, preocupado, saluda y
  sin servicio; quieto con movimiento reducido y en pausa fuera de vista; «Conoce a PhD
  Radrigan» en la portada; reacciona cuando un paso pasa o una compilación falla, y presenta
  las comprobaciones del cableado.

## 0.12.0 — sin publicar

La plataforma se instala en el notebook de un alumno, y el servidor del curso tiene tamaños
medidos.

- **Tres perfiles de instalación** y un solo lanzador (`embedded-ia`) para Windows, macOS y Linux
  (amd64 y arm64), que se abre con doble clic: **Lite** (la guía servida en el equipo, sin Docker y
  sin Internet), **Standard** (más compilar y emular) y **Full** (más Dr. Siete en el notebook).
  `embedded-ia doctor` recomienda uno; además `install`, `start`, `stop`, `status`, `update` y
  `uninstall`; `bundle` arma un archivo para equipos sin Internet.
- **Servidor del curso:** en Ajustes → Servidor del curso, la compilación, la emulación y Dr.
  Siete van al servidor del curso y la guía sigue en el notebook (`LAPTOP_CLIENTS=on` en el
  servidor).
- **El avance como archivo:** Ajustes → Descargar mi avance / Cargar el avance desde un archivo,
  para cambiar de computador o guardar una copia. Un archivo de avance nunca cambia el servidor del
  curso.
- **Presets de servidor** small, medium y large (`DEPLOY_PRESET`), `make deploy-doctor` y una
  prueba de carga (`tools/loadtest`) con la capacidad medida en `docs/servidor.md`.
- **La fila de Dr. Siete:** por orden de llegada y con el lugar a la vista mientras se espera;
  `ASSISTANT_SLOTS` respuestas a la vez en un servidor con GPU.
- El WebSocket del emulador rechaza páginas de otros sitios (`RUNNER_ALLOWED_ORIGINS` para
  agregar más).
- Los puertos del API y del runner escuchan solo en 127.0.0.1.
- Guías: `docs/instalar-alumnos.md`, `docs/servidor.md`.

## Antes

Etapas 0 a 11 (packs de placas, teoría, KiCad, compilación y emulación, Dr. Siete, despliegue,
Arduino Uno, Raspberry Pi): ver [docs/arquitectura.md](docs/arquitectura.md) y [docs/avance.md](docs/avance.md).
