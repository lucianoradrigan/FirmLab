# Empezar

## Qué es FirmLab

FirmLab es un laboratorio de firmware y electrónica que corre en tu navegador. Escribes el programa, armas el circuito y lo ves funcionar con placas y sensores simulados; después, el mismo programa se graba en la placa real. Funciona sin Internet, está en español y en inglés, y no pide cuenta.

[[fig:portada|La portada: qué hace FirmLab, los videos y la entrada a cada sección.]]

Tiene dos secciones:

| Sección | Para quién | Qué trae |
|---|---|---|
| **Universidad** | Cursos de microcontroladores y de diseño de PCB | Laboratorios en varias placas, proyectos, hoja de datos, teoría, PCB con KiCad, circuitos de potencia |
| **Colegio** | 14 a 18 años | Proyectos con el Arduino Uno en un banco 3D, piezas explicadas simple y material para docentes |

## Tu primera media hora

1. Abre FirmLab y pulsa **Entrar a Universidad** (o **Entrar a Colegio** y ve al capítulo 10).
2. En la barra **Placa**, elige la placa que tienes. Si no tienes ninguna, elige **Arduino Uno R3**: su emulador corre entero en el navegador.
3. Ve a **Laboratorios → Guiados** y abre **UNO-01 Parpadeo**.
4. Lee el objetivo, mira el cableado y baja hasta **Vista previa**.
5. Pulsa **Compilar y ejecutar**. Mira el monitor serie y los pines.
6. Cambia un número del código, por ejemplo el de la espera, y vuelve a ejecutar. (Con el perfil Lite corre el programa ya compilado: para probar cambios hace falta el servidor del curso, o Standard.)
7. Marca los pasos. Si te trabas, pulsa **Pedirle una pista a PhD Radrigan**.

## Instalar

Hay tres perfiles. El instalador revisa tu equipo y elige solo: con Docker instala Full; sin Docker, Lite.

| Perfil | Qué trae | Qué necesita | Espacio |
|---|---|---|---|
| **Lite** | La guía, Colegio completo, las simulaciones, el emulador del Uno, la teoría y los tutoriales de PCB | Solo un navegador | unos 125 MB |
| **Standard** | Lo de Lite, más compilar tu código y emular la ESP32-S3 y la STM32 | Docker | unos 10 GB |
| **Full** | Lo de Standard, más PhD Radrigan, el tutor, en tu equipo | Docker. Con 16 GB de memoria o una GPU responde rápido | unos 17 GB |

Descomprime el archivo que te dio tu docente en una carpeta tuya y ábrelo así:

| Sistema | Cómo se abre |
|---|---|
| **Windows** | Doble clic en `start.bat`. Si Windows avisa que viene de Internet: **Más información → Ejecutar de todas formas** |
| **macOS** | Clic derecho → **Abrir** sobre `FirmLab.command` |
| **Linux** | `sh install.sh` en una terminal, dentro de la carpeta |

- **Dirección:** queda en `http://127.0.0.1:5180`, o en el puerto libre siguiente. Es siempre la misma en tu equipo.
- **Cerrar:** cierra la ventana del lanzador o pulsa Ctrl+C.
- **Elegir otro perfil:** `sh install.sh lite` (o `standard`, `full`). En Windows, `install.ps1 lite`.
- **Sin Internet:** tu docente puede darte un paquete en un pendrive: `firmlab install --from firmlab-bundle.tar`.
- **Con Lite también puedes compilar:** escribe la dirección del servidor del curso en **Ajustes → Servidor del curso**.

> La instalación en Linux está probada en Ubuntu 24.04 con Lite. Los pasos de Windows y macOS usan los mismos programas, pero todavía no se recorrieron en un equipo real.

## Moverse por la plataforma

[[fig:barra|Arriba, las dos secciones; debajo, el idioma, el tema y los ajustes; en la barra azul, las partes de la sección.]]

| En la barra | Qué encuentras |
|---|---|
| **Laboratorios** | Los laboratorios guiados, tus proyectos y los protocolos |
| **Hoja de datos** | El chip de tu placa por dentro: pines, periféricos, memoria, relojes y consumo |
| **Teoría** | Los dos libros del curso: firmware y diseño de PCB |
| **PCB** | Tutoriales de KiCad, calculadoras, ejercicios, revisión de tu proyecto y circuitos |
| **Placas** | La galería de placas con su modelo 3D, y los sensores |

La **placa activa** manda en toda la plataforma: laboratorios, pines, hoja de datos y modelo 3D la siguen. Se cambia en el selector **Placa** o en la galería. También viaja en la dirección de la página: un enlace que compartas se abre con la misma placa.

Al pie de cada página están **Buscar recursos**, **La biblioteca de piezas** y **Ayuda**.

# Laboratorios guiados

## Encontrar un laboratorio

[[fig:labs|La entrada de Laboratorios: Guiados o Proyectos, y cuánto llevas en tu placa.]]

En **Guiados** están todos los de tu placa, por tema. Al cambiar la placa cambia la lista. La marca junto a cada uno dice hasta dónde se comprobó:

| Marca | Qué quiere decir |
|---|---|
| **hecho por ti** | Marcaste todos sus pasos |
| **funciona en la placa** | Se probó en una placa real |
| **compilado, sin flashear** | Compila, pero nadie lo grabó aún en una placa |
| **sin probar aún** | Funciona en la simulación; falta probarlo en hardware |
| **previsto** | Todavía no está listo |

[[fig:catalogo|El catálogo de la ESP32-S3. Cada fila es un tema y cada ícono, un laboratorio.]]

Los códigos te ayudan a ubicarte:

| Código | Tema | Placa |
|---|---|---|
| UNO | Primeros pasos: parpadeo, serie, PWM, botón, ADC, UART | Arduino Uno |
| OBJ | Objetos completos: barrera, radar, lámpara, cerradura, seguidor de luz | Arduino Uno |
| SYS | Sistemas de control: motor con PID, paso a paso, brazo, robot que se equilibra | Arduino Uno |
| SEN | Sensores por I²C y SPI, con el driver escrito desde la hoja de datos | ESP32-S3 |
| MOD y POT | El módulo suelto, y baterías y potencia | ESP32-S3 |
| ST y STA | STM32 con HAL, y con STM32duino | NUCLEO-G474RE |
| RPI | Python en Linux | Raspberry Pi |

La ESP32-S3 suma temas de Wi-Fi, RFID y NFC, IoT, Bluetooth, sonido, pantalla y ESP-IDF en C.

Más abajo, **¿Qué hay en tu banco?** hace el camino inverso: marca las piezas que tienes y te dice qué laboratorios puedes hacer ya y cuáles te piden una pieza más.

## La página de un laboratorio

[[fig:lab|SEN-02. La barra lleva a cada parte; a la izquierda, los pines que usa el laboratorio.]]

La barra de arriba queda fija y lleva a cada parte:

1. **Objetivo:** qué vas a lograr.
2. **Preparación:** qué saber antes, el tiempo y qué hace falta para la placa real.
3. **Cablear:** la tabla de conexiones y el esquemático.
4. **Pasos:** de a uno, con lo que debes ver en cada caso.
5. **Vista previa:** el programa corriendo.
6. **Kit:** datos, una falla escondida y un informe.

La otra pestaña, **Lee el código**, abre el programa con un lector guiado.

### Cablear

[[fig:conexion|La conexión: la tabla, y el mismo circuito como esquemático, diagrama y lista de piezas.]]

- Acerca, aleja o elige **Hoja completa** para ver mejor el esquemático.
- El selector **Red** marca un cable en todo el dibujo.
- **SVG** y **PDF** guardan el dibujo; **Netlist KiCad** y **.kicad_sch** lo abren en KiCad.
- **Abrir como proyecto** hace una copia tuya, donde puedes cambiar pines y piezas.

> Con una placa real: desconecta el USB antes de cambiar cables, y no lo desconectes mientras se graba el programa.

### Pasos

[[fig:pasos|Un paso: qué hacer, qué deberías ver, la casilla y el botón de la pista.]]

Cada paso dice qué hacer y qué deberías ver. Muchos **se comprueban solos** cuando el emulador imprime la salida esperada; los demás los marcas tú con **Lo hice**. **Siguiente** se habilita al completar el paso. **¿Por qué funciona?** explica la idea cuando ya lo lograste.

### Leer el código

[[fig:codigo|El lector de código: cada parada explica una parte del programa.]]

Avanza parada por parada, o toca cualquier línea para saber qué hace. En **Ajustes** eliges cuánto te explica: **Principiante**, **Explorador** o **A fondo**.

## El kit: practicar por tu cuenta

[[fig:kit|El kit: los datos, el programa con la falla y las pistas, que se abren de a una.]]

El kit está al final de los laboratorios que lo traen:

- **Antes de empezar:** preguntas para responder sin buscar. Al final, compara.
- **Datos para analizar:** un gráfico y su archivo CSV.
- **Encuentra la falla escondida:** el programa con un solo cambio que lo daña. Descárgalo, pégalo en el editor y busca la causa. Hay tres pistas.
- **Informe y rúbrica:** una plantilla y cómo se evalúa.

Los kits están escritos con **datos simulados** y siguen **pendientes de revisión docente**.

# Simular y emular

## Qué corre en cada caso

No todo se ejecuta igual, y cada laboratorio lo dice:

| Motor | Qué ejecuta | Dónde corre |
|---|---|---|
| **Simulado** | La idea del laboratorio, reescrita para el navegador. No es tu programa | Tu navegador |
| **avr8js** | El programa real del Arduino Uno (el `.hex`) | Tu navegador |
| **WebAssembly** | El driver en C del sensor, sin el resto de la ESP32-S3 | Tu navegador |
| **QEMU** | El firmware completo de la ESP32-S3 | El servidor, o tu equipo con Standard |
| **Renode** | El firmware completo de la STM32G474 | El servidor, o tu equipo con Standard |
| **Pyodide** | Python para la Raspberry Pi, con pines simulados | Tu navegador (no en Safari) |

**Compilar un cambio en C o C++ siempre necesita el servidor**, aunque después corra en tu navegador. Python no: se ejecuta directo.

Los sensores responden registro por registro, como dice su hoja de datos. Los motores, el robot y las baterías son **modelos con cifras ilustrativas**: sirven para entender el control, no para medir.

> Que funcione en la simulación no prueba que funcione en tu placa. Un cable suelto, una fuente débil o una pieza distinta no se simulan.

## Compilar y ejecutar

[[fig:correr|SYS-02 corriendo: el editor, los botones y el monitor serie.]]

1. Cambia el código en el editor, si quieres.
2. Pulsa **Compilar y ejecutar**. Si hay un error, aparece con su archivo y su línea; el botón te lleva ahí.
3. Mira el **monitor serie**. Para hablarle al programa, escribe en la última línea y pulsa Enter.
4. **Detener** termina; **Reiniciar la placa** es el botón de reset; **Volver al código del lab** deshace tus cambios.
5. **Descargar firmware** te da el archivo para grabar la placa.

La **velocidad del monitor** tiene que ser la del programa (`Serial.begin`). Si no coinciden, sale basura, igual que en la realidad: UNO-06 trata de eso, y **La línea UART por dentro** lo muestra bit a bit.

Una sesión en el servidor dura como mucho 15 minutos; si termina, ejecuta de nuevo.

## Mover el mundo

[[fig:motor|SYS-02: el motor simulado. Con «Freno en el eje» lo cargas y ves cómo el control recupera la velocidad.]]

Debajo del monitor están los controles de cada laboratorio: un botón, un potenciómetro, la temperatura de un sensor, el freno de un motor o un empujón al robot. Se mueven **mientras el programa corre**.

En los sensores que lo permiten, los datos pueden venir de tu control (**Manual**) o de un **modelo** con datos medidos o sintéticos.

## Encontrar un error

[[fig:i2c|El registro I²C: cada transacción con su instante, el dispositivo, el registro y la respuesta.]]

- **Transacciones I²C:** quién habló, a qué registro, con qué datos, y si contestó (**ACK**) o no (**NACK**).
- **Tiempos reales o ideales:** con los reales, un chip no contesta mientras se reinicia y una medición tarda lo suyo. Con los ideales todo es instantáneo. Un driver que solo funciona con los ideales fallará en la placa.
- **Pines que maneja el firmware:** el estado de cada salida, con la frecuencia y el ciclo del PWM.
- **Consumo estimado:** cuánto gasta el chip y cada sensor según su hoja de datos, y cuánto duraría una batería.
- **Qué modela este emulador:** lo que se simula y lo que no.

## Controlar el tiempo

[[fig:tiempo|El control del tiempo, en el banco de Colegio.]]

En los proyectos y en el banco de Colegio puedes:

- **Pausar** y **seguir**;
- cambiar la **velocidad**, de 0,1× a 4×. Al lado se ve la velocidad que tu equipo logra de verdad;
- **volver atrás** con la barra, para mirar lo que ya pasó. No deshace el programa: muestra lo registrado. **En vivo** te devuelve al presente.

Si el motor no se puede pausar, la página lo dice.

## Un ejemplo completo: el sensor que no contesta

Este recorrido usa SEN-03, el sensor de movimiento BMI270 en la ESP32-S3. Muestra cómo se encuentra un error que un simulador simple no ve.

1. Elige la placa **ESP32-S3 DevKitC** y abre **SEN-03**.
2. En **Vista previa**, elige **QEMU (firmware completo)** y pulsa **Compilar y ejecutar**. El monitor muestra la aceleración y el giro.
3. Abre **Transacciones I²C**: todas dicen **ACK**.
4. Pulsa **Detener**. En la pestaña `bmi270.c`, busca `CMD_SOFT_RESET`: es el reinicio del sensor. Más abajo hay una espera, `bus->delay_ms(bus->ctx, 2);`.
5. Borra esa espera y vuelve a compilar. Ahora aparece un **NACK**, y un aviso explica que el programa le habló a un chip que todavía estaba arrancando.
6. Elige **Tiempos ideales** y ejecuta otra vez: el mismo código con el error pasa. Por eso conviene probar con **Tiempos reales**.
7. Pulsa **Volver al código del lab** para recuperar la espera.

# Proyectos

## Crear uno

[[fig:proyectos|Tus proyectos: empieza uno en blanco, abre un archivo o parte de uno guiado.]]

Un proyecto une una o más placas con sus piezas. En **Laboratorios → Proyectos** puedes crear uno en blanco, abrir un archivo `.firmlab.json` o empezar uno de los cuatro guiados: nodo y pasarela por MQTT, placa de tiempo real con una Pi, red de sensores y dos placas sin router.

1. **Placas:** marca las que usarás.
2. **Conexiones:** quién habla con quién, y por dónde: UART, USB, I²C, SPI, CAN, Wi-Fi o Bluetooth.
3. **Piezas:** elige una y pulsa **Agregar y conectar**. FirmLab escoge los pines y explica cada uno; con **Cambiar pines** eliges otros.
4. **Comprobaciones:** los errores de cableado, con el botón **Arreglar** cuando tienen arreglo automático.

Las comprobaciones encuentran pines repetidos o que no sirven, direcciones I²C que chocan, 5 V hacia un pin de 3,3 V, y motores alimentados desde un pin.

## Las vistas

[[fig:esquematico|El mismo proyecto como esquemático. Se dibuja solo desde las conexiones.]]

**Diagrama**, **Esquemático**, **3D**, **Código** y **Lista de piezas** muestran el mismo proyecto. Si eliges una pieza en una, queda marcada en las demás. En el esquemático puedes arrastrar los bloques; **Ordenar** los devuelve a su lugar.

[[fig:tresd|La vista 3D: arrastra para girar y usa la rueda para acercarte.]]

## Simular el proyecto

**Simular** corre el programa de una placa y el esquemático muestra la actividad de sus redes. Cada placa se simula aparte. Si las une un enlace **UART** entre placas compatibles, pon a correr las dos y se hablan de verdad.

## La red IoT

[[fig:red|La red de sensores corriendo: los mensajes enviados, entregados, perdidos y reenviados en cada enlace.]]

La red describe nodos, una pasarela y un broker, con enlaces MQTT, UDP, TCP, BLE o ESP-NOW. Con **Arrancar** corre en el navegador; puedes subir la pérdida o la latencia, o cortar un enlace, y mirar qué hace cada protocolo. El **explorador de radio** estima el alcance a cada distancia. Los nodos de la red son modelos de comportamiento, no firmware emulado, y FirmLab nunca transmite por radio.

## Guardar y entregar

- El proyecto se guarda solo en tu navegador.
- **Incrementos:** divide el trabajo en partes que funcionen. **Guardar incremento** deja una copia a la que puedes volver.
- **Descargar (.firmlab.json)** te da un archivo para entregar, compartir o llevar a otro equipo.

## Un ejemplo completo: un nodo sensor con pantalla

1. En **Laboratorios → Guiados**, baja a **Varias placas** y pulsa **Empezar este laboratorio** en **Nodo sensor y pasarela por MQTT**. Se crea un proyecto tuyo, con una ESP32-S3 y una Raspberry Pi 5.
2. En **Piezas**, elige el **BME688** y pulsa **Agregar y conectar**. Queda en el bus I²C, con su dirección y sus pull-ups.
3. Agrega la pantalla **ST7789**: queda en SPI, con su propio pin de selección.
4. Mira **Comprobaciones**. Si hay algo que corregir, usa **Arreglar** o cambia el pin.
5. En **Vistas del proyecto**, abre **Esquemático** y revisa las conexiones. **.kicad_sch** lo guarda para KiCad.
6. Abre **3D** para ver el montaje antes de cablear.
7. Pulsa **Simular** en la Raspberry Pi 5 para correr su programa. Para simular la ESP32-S3, pulsa antes **Cambiar a Arduino-ESP32**: el servidor todavía no compila proyectos en ESP-IDF.
8. Sigue los **Incrementos** de a uno, y descarga el proyecto cuando termines.

# Piezas, placas y hoja de datos

## Piezas

[[fig:piezas|La biblioteca de piezas, por tipo.]]

Cada pieza tiene su ficha con cinco pestañas: **Qué es**, **Conexión** (en cada placa), **Código**, **Especificaciones** (con su fuente) y, en las que tienen modelo, **Pruébalo**. **Especificaciones** dice en qué motores se simula.

También puedes hacer las tuyas:

- **Agregar una pieza:** un sensor, actuador, pantalla o entrada que no esté. FirmLab la conecta, la revisa y la dibuja.
- **Crear tu chip I²C:** escribe la tabla de registros de un chip y háblale desde el Uno o la ESP32-S3. Sirve para aprender a leer una hoja de datos, o para escribir el driver antes de que llegue la pieza.

[[fig:chip|Tu chip I²C: a la izquierda, su tabla; a la derecha, el programa que le habla.]]

## Placas

[[fig:placas|La galería de placas. Marca «Comparar» para verlas lado a lado, hasta cuatro.]]

Cada tarjeta dice qué se puede hacer con la placa:

- **Catálogo:** pines, documentos y modelo 3D.
- **Simulada:** tiene laboratorios que corren en el navegador.
- **Emulada:** su firmware corre sin cambios en un emulador.

[[fig:placa|La página de una placa: los puntos numerados llevan a cada componente.]]

La página de la placa trae su modelo 3D, sus laboratorios, sus documentos oficiales y qué cubre su emulador. Con **Agregar una placa** creas la tuya en siete pasos: datos, pines, hardware, imágenes, documentos, firmware y revisión.

En la galería también están **Sensores**, con el consumo de cada uno, y la **Calculadora de consumo**.

## Hoja de datos

Explica el chip de tu placa por dentro, en cuatro partes: **Dentro del chip**, **Pines y alimentación**, **Atlas de periféricos** y **Memoria, relojes y consumo**. Cada dato cita el documento del fabricante. Antes de elegir un pin, mira aquí los que conviene evitar.

[[fig:datos|La hoja de datos de la ESP32-S3.]]

# Teoría

[[fig:teoria|El libro de PCB en español, en la vista web, con su índice.]]

Son dos libros: **firmware** (en inglés) y **diseño de PCB** (en inglés, y en español en la vista web; la traducción todavía no la revisa su autor).

- **Vista libro:** el PDF, con índice, búsqueda, zoom y números de página.
- **Vista web:** el capítulo como página. Aquí llegan los enlaces de los laboratorios y del tutor.
- Bajo el índice, **Labs de este capítulo** lleva de la teoría a la práctica.

# Diseño de PCB

## La ruta

[[fig:pcb|Diseño de PCB en la práctica: seis temas en orden y las herramientas.]]

Necesitas **KiCad 10** en tu equipo para seguir los tutoriales; las herramientas de esta sección funcionan en el navegador. Los seis temas son: fundamentos, bibliotecas y footprints, potencia, integridad de señal y RF, verificación y fabricación, y proyectos.

## Un tutorial

[[fig:tutorial|Un paso: qué hacer, el dibujo de KiCad con los puntos numerados, lo que debes ver y el error típico.]]

Son 16 tutoriales, un paso por pantalla. En cada paso puedes:

- comparar tu trabajo con el dibujo de KiCad;
- **abrir ese paso en KiCad**, con un ZIP del proyecto tal como debe quedar;
- mirar el esquemático o la placa ahí mismo, sin KiCad;
- pulsar **Marcar como hecho** para guardar tu avance.

## Practicar

[[fig:fallas|Encuentra la falla: mira la placa y elige qué está mal.]]

- **Mini ejercicios de trazado:** cinco problemas de un minuto. Mueves las piezas hasta que la regla se cumple.
- **Encuentra la falla:** quince placas que no deberían ir a la fábrica y ocho que volvieron con un problema.
- **Calculadoras:** ancho de pista, pull-ups de I²C, reflexión, RS-485, filtro del ADC, cargador y LDO.
- **De la pieza a KiCad:** cómo elegir una pieza y tener su símbolo y su footprint.

Los ejercicios y las calculadoras son modelos simplificados: no reemplazan el DRC de KiCad ni la hoja de datos.

## Revisar tu proyecto

[[fig:revisar|El resultado de la revisión, con cada aviso explicado.]]

1. Guarda y cierra el proyecto en KiCad.
2. Comprime su carpeta en un ZIP, de hasta 20 MB.
3. Súbelo en **PCB → Revisa tu proyecto KiCad**.

FirmLab corre el ERC y el DRC de KiCad 10 y explica cada aviso, con un enlace a la teoría. El proyecto se borra del servidor al terminar. Necesita Standard, Full o el servidor del curso.

# Circuitos, baterías y potencia

> **Todo este capítulo está pendiente de revisión docente y no se ha probado en hardware.** Es para diseñar y simular. No lo uses como instrucciones para cargar una batería real.

## El circuito mínimo

**PCB → Circuitos → Circuito mínimo del ESP32-S3-WROOM-1** muestra qué necesita el módulo suelto para arrancar: alimentación, condensadores, la red de EN, los botones y la consola. Eliges cada pieza, un revisor dice qué falta y de dónde sale cada regla, y la simulación muestra si arranca. Los laboratorios MOD-01 a MOD-04 lo recorren paso a paso.

## Baterías y potencia

[[fig:potencia|Carga rápida: eliges la celda, el cargador de pared y la temperatura, y ves las curvas.]]

Son ocho bloques: leer la batería, cargar una celda con seguridad, carga lineal y calor, carga rápida con USB-C, balancear celdas, protección, carga inalámbrica y el presupuesto de un nodo. Cada uno trae su cálculo, sus curvas, el esquemático para KiCad y su programa. Los laboratorios POT los siguen.

Si algún día lo llevas a un banco real, hazlo con tu docente y respeta siempre esto:

- La primera prueba de un cargador **nunca se hace con una celda**: se usa una carga electrónica o una fuente, con límite de corriente.
- Celda con protección propia, fusible y termistor pegado a ella.
- Solo un cargador hecho para esa celda, con la tensión y la corriente de su hoja.
- Sobre una superficie que no se queme, y nunca sin supervisión.
- Nunca una celda hinchada, golpeada o mojada. Los packs no se abren ni se sueldan.

# PhD Radrigan, el tutor

[[fig:tutor|Una respuesta del tutor, con sus fuentes.]]

PhD Radrigan es un modelo de lenguaje que corre en tu equipo o en el servidor del curso, sin Internet. Se abre desde el botón de abajo a la derecha. Viene con el perfil Full.

- **Qué hace:** explica, da pistas y te lleva a la página donde está escrito. Puede mostrar un ejemplo corto.
- **Qué no hace:** no resuelve tus laboratorios ni corrige tu código por ti.
- **Tutor o Directo:** con **Tutor** te guía con pistas y una pregunta; con **Directo** responde de una vez.
- **Contexto:** bajo el chat se ve qué va con tu pregunta: tu placa, el laboratorio, el monitor o los errores. Puedes quitar la placa con la ✕.

Para una buena respuesta, pregunta una cosa a la vez y di qué esperabas y qué pasó.

> Se puede equivocar: es un modelo pequeño. Revisa las fuentes que enlaza. Si una respuesta no cita ninguna, la página te lo avisa.

La primera pregunta tarda más, porque carga el modelo. Sin GPU, una respuesta puede tardar cerca de un minuto. La conversación no se guarda: se pierde al recargar.

# Colegio

## Los proyectos

[[fig:colegio|La sección Colegio.]]

Diez proyectos en orden, del primer LED a una barrera de estacionamiento, y cuatro extra con motores y luces de colores. Todos funcionan sin placa y sin Internet. En **Crea el tuyo** eliges piezas y escribes tu propio programa; en **Piezas** y en el **Glosario** está cada cosa explicada en simple.

## El banco

[[fig:banco|El banco 3D con el servo del proyecto 7.]]

1. Lee qué vas a construir y mira los materiales.
2. Arma: arrastra una pieza a la protoboard, y para un cable haz clic donde empieza y donde termina.
3. ¿No sabes cómo seguir? **Siguiente paso** pone solo la próxima pieza o el próximo cable y lo explica. **Ármalo por mí** pone todo.
4. Mira los **Avisos**: dicen qué falta y qué pasaría en la realidad.
5. Pulsa **Probar**, y toca los botones, gira las perillas o mueve los objetos.
6. Haz los pasos de código: se marcan solos.

| Para | Haz esto |
|---|---|
| Girar una pieza | Elígela y pulsa R |
| Borrar | Elígela y pulsa Supr |
| Deshacer | Ctrl+Z |
| Cancelar un cable | Esc |
| Armar sin mouse | **Conectar con el teclado** |
| Ver desde arriba, o si el 3D va lento | **Vista 2D** |

**Seguridad en Colegio:** el Arduino va siempre con el cable USB. Los motores usan un portapilas de 3 pilas AA, y su positivo nunca toca el Arduino. Colegio no enseña a cargar baterías. Un kit con LiPo solo existe si el docente lo habilita; viene apagado.

# Para docentes

[[fig:docentes|La página para docentes de Colegio.]]

**Colegio → Docentes** trae una ruta para prepararse en dos o tres horas, la planificación de cada proyecto (clases de 45 y 90 minutos, preguntas, rúbrica y errores frecuentes), la lista de compras por grupo y cómo empieza el banco en cada proyecto.

| Quiero | Cómo |
|---|---|
| Usarlo sin Internet | Instala **Lite** en cada equipo |
| Que todos entren directo a Colegio | `firmlab start --seccion colegio`, o `FIRMLAB_SECCION=colegio` en el servidor |
| Ocultar «Ármalo por mí» | En **Docentes → El banco en clase**, o `FIRMLAB_ARMALO=no` en el servidor |
| Ver las soluciones | El **modo docente** |
| Un servidor para todo el curso | La guía `docs/servidor.md` |
| Agregar una placa, una pieza o un laboratorio | La guía `docs/docentes.md` |

> El modo docente oculta las soluciones, pero no las protege: están en el repositorio público. No uses estos desafíos como prueba calificada sin cambiarlos.

En Universidad, los kits traen rúbrica y tiempo en clase, y el modo docente muestra las respuestas. Los textos de los kits, de potencia y de baterías están pendientes de tu revisión.

# Ajustes y tu avance

[[fig:ajustes|Ajustes.]]

En **Ajustes** (el engranaje) eliges el idioma, el nivel de las explicaciones, cómo se ve el código, el tema claro u oscuro, el movimiento y la calidad del 3D. Los cambios se aplican al instante.

**Tu avance vive en el navegador**, no en una cuenta:

- Usa siempre el mismo navegador y la misma dirección.
- Antes de cambiar de equipo o de borrar los datos del navegador, pulsa **Ajustes → Descargar mi avance**.
- En el otro equipo, usa **Cargar el avance desde un archivo**.
- En un computador compartido, descarga tu avance al terminar la clase.

# Si algo falla

| Qué pasa | Qué hacer |
|---|---|
| «El runner que compila y emula no está corriendo» | Tu perfil es Lite. Instala Standard o Full, o usa el servidor del curso |
| «Todos los emuladores están en uso» | Espera un minuto y prueba de nuevo |
| No compila | Lee el **primer** error y ve a su línea: los demás suelen salir de ese |
| El monitor muestra basura | Pon la misma velocidad que en `Serial.begin` |
| El sensor no contesta (NACK) | Revisa la dirección, SDA y SCL, y si el driver espera después del reinicio |
| Funciona en la simulación y no en la placa | Revisa alimentación, GND común, pines y dirección. Mide antes de cambiar el código |
| El 3D va lento o no aparece | En Ajustes baja la calidad del 3D, o usa la **Vista 2D** |
| La Raspberry Pi no corre en Safari | Usa Chrome, Edge o Firefox |
| PhD Radrigan no está disponible | Necesita el perfil Full o el servidor del curso |
| PhD Radrigan responde lento | Sin GPU es normal. Usa preguntas cortas, o el servidor del curso |
| La página no abre | Mira la dirección en la ventana del lanzador: pudo tomar otro puerto |
| Perdiste el avance | Vuelve al mismo navegador y dirección, o carga tu archivo |

`firmlab doctor` dice qué tiene tu equipo y qué falta; `firmlab status`, qué está corriendo.

Para actualizar, descomprime la versión nueva sobre la misma carpeta y ejecuta `firmlab update`: conserva tu avance, tus placas y los modelos del tutor. Para quitarla, `firmlab uninstall`.

Dentro de la plataforma, **Ayuda** (al pie de cada página) tiene guías cortas de cada parte.
