# Capturas de sensores con la IM-V2: guía para el estudiante

Esta guía explica cómo grabar los movimientos y cambios de ambiente que FirmLab necesita para que sus
sensores simulados se comporten como los reales. No necesitas programar ni instalar nada: todo se hace
con **Google Chrome o Microsoft Edge** en un computador con Windows, macOS o Linux.

Si algo no funciona, puedes pedir ayuda a una IA en el navegador. Al final de la guía hay un texto
listo para copiar y pegarle.

## Qué hay en esta carpeta

| Archivo | Para qué |
|---|---|
| `GUIA.md` | Esta guía. |
| `captura.html` | La página que graba. Se abre con doble clic, en Chrome o Edge. |
| `firmware-captura-im-v2.bin` | El programa que hay que cargar en la placa una vez, antes de empezar. |
| `notas.md` | Una plantilla para anotar el lugar y lo que usaste. Se entrega con las capturas. |

## Qué necesitas

- La placa IM-V2 y un cable **USB-C de datos**. Algunos cables solo cargan: si el computador no ve la placa, prueba con otro.
- Una mesa de madera o plástico, lejos de cosas de metal.
- Para los escenarios:
  - un **imán de refrigerador**;
  - un **celular** que pueda vibrar y una goma elástica para sujetar la placa encima;
  - un **ventilador** (o una ventana con corriente de aire);
  - un **libro o una caja**, para apoyar la placa de canto.
- Alrededor de **1 h 30 min** en total, que pueden repartirse en varios días.

## Paso 1: cargar el programa de captura en la placa (solo la primera vez)

1. Abre en Chrome o Edge la página oficial de Espressif: **https://espressif.github.io/esptool-js/**
2. Conecta la placa por el USB-C.
3. En la sección **Program**, deja *Baudrate* en 460800 y pulsa **Connect**.
4. Elige el puerto que dice **USB JTAG/serial debug unit** (o Espressif) y pulsa *Conectar*.
5. En *Flash Address* escribe **0x0**. En *File* elige `firmware-captura-im-v2.bin`.
6. Pulsa **Program** y espera a que la barra llegue al 100 %. Tarda menos de un minuto.
7. Pulsa **Disconnect**. Después, desenchufa el cable y vuelve a enchufarlo.

**No uses «Erase Flash»**: no hace falta y borra más de lo necesario.

Si en el paso 3 o en el 6 no logra conectarse, pon la placa en modo de carga y repite desde el paso 3:

1. Mantén presionado el botón **BOOT**.
2. Presiona y suelta **RESET**.
3. Suelta **BOOT**.

## Paso 2: abrir la página de captura

1. Haz doble clic en `captura.html`. Si se abre en otro navegador, haz clic derecho y elige *Abrir con › Chrome* (o Edge).
2. En **1 · Datos de la sesión** completa:
   - tu nombre;
   - la placa como `chip-a` (no escribas números de serie);
   - el lugar y las condiciones.

   La página los recuerda para la próxima vez.
3. En **2 · Conectar la placa** pulsa **Conectar** y elige el puerto de la placa. Debe aparecer en verde «Conectada: firmware de captura para la IM-V2».
   - Si dice que la placa tiene otro firmware, vuelve al paso 1.
   - Si dice que no responde, desenchufa la placa, vuelve a enchufarla y pulsa *Conectar* otra vez.
   - **Cierra cualquier otra página o programa que use la placa**, como la de esptool: dos programas no pueden usar el puerto a la vez.

## Paso 3: grabar cada escenario

Para cada escenario:

1. Elígelo en **3 · Escenario**. La página propone la sesión que falta (s01 o s02).
2. Lee «Qué hacer» y prepara lo que necesitas.
3. Pulsa **Iniciar captura**. Hay una cuenta regresiva de 5 s y la grabación empieza.
4. Sigue la **pantalla azul**:
   - arriba dice qué hacer ahora;
   - antes de cada acción suenan **3, 2, 1** y aparece **¡AHORA!**: haz la acción en ese momento;
   - abajo dice qué viene después.
5. Si pasa algo inesperado (se movió la placa, se cayó el cable, entró alguien), pulsa la **barra espaciadora**. Eso deja una marca con la hora, y después lo cuentas en «Notas».
6. Al terminar, la sección **4 · Revisión** dice si salió bien:
   - **«Bien: guárdala»**: pulsa **Guardar archivo .txt**.
   - **«Conviene repetirla»**: guárdala igual (el archivo sale con `_revisar` en el nombre), escribe en «Notas» qué pasó y repite el escenario con la sesión siguiente (s03).
7. Cada escenario se graba **dos veces**, s01 y s02, idealmente en momentos distintos. La tabla «Capturas guardadas» marca lo que ya está hecho.

Los archivos quedan en la carpeta de **Descargas**, con nombres como `im-v2_giro-z_s01.txt`. **No los renombres ni los abras para editarlos.**

### Orden recomendado

El sensor de ambiente (BME688) necesita **10 minutos encendido** antes de grabar. Por eso conviene empezar por los de movimiento y terminar con los de ambiente.

| # | Escenario | Sensor | Duración | Qué necesitas |
|---|---|---|---|---|
| 1 | `seis-caras` | BMI270 (movimiento) | 3 min 30 s | un libro o una caja para apoyarla de canto |
| 2 | `giro-x` | BMI270 | 1 min | — |
| 3 | `giro-y` | BMI270 | 1 min | — |
| 4 | `giro-z` | BMI270 | 1 min | — |
| 5 | `agitar` | BMI270 | 1 min | sujetarla firme |
| 6 | `golpecito` | BMI270 | 1 min 10 s | — |
| 7 | `vibracion` | BMI270 | 2 min | celular y goma elástica |
| 8 | `giro-horizontal` | BMM350 (brújula) | 1 min 40 s | mesa lejos de metales y del notebook |
| 9 | `iman-cerca` | BMM350 | 1 min 40 s | imán de refrigerador |
| 10 | `cerca-notebook` | BMM350 | 2 min | un notebook y un cable USB largo |
| 11 | `soplido` | BME688 (ambiente) | 6 min | — |
| 12 | `mano-encima` | BME688 | 5 min | — |
| 13 | `ventilacion` | BME688 | 6 min | ventilador |

Una vuelta completa (los 13) dura unos 33 minutos de grabación. Con las dos sesiones y la preparación, calcula 1 h 30 min.

### Cuidados

- **Seis caras:** con los componentes hacia ti y el USB-C abajo, «izquierdo» y «derecho» son los bordes de tu izquierda y tu derecha. En cada cara, la placa debe quedar **quieta** 30 s; apóyala contra el libro.
- **Giros:** lentos, una vuelta completa en unos 15 s, sin que el cable tire.
- **Agitar:** sujétala firme y que el cable no se suelte.
- **Golpecito:** golpea **la mesa**, a 5 cm de la placa, no la placa.
- **Imán:** **nunca toques la placa con el imán**; acércalo hasta unos 10 cm.
- **Brújula (BMM350):** el celular, el notebook y las cosas de metal deben quedar a más de 50 cm, salvo en `cerca-notebook`.
- **Ambiente (BME688):**
  - no respires sobre la placa entre soplidos;
  - en `mano-encima`, la mano va a unos 2 cm, sin tocar la placa;
  - en `ventilacion`, el ventilador va a 1 m.
- **No conectes nada más a la placa:** ni batería, ni la entrada de 12–24 V, ni nada en el relé o en los conectores. Solo el USB-C.

## Paso 4: entregar los datos

1. Crea una carpeta llamada `capturas-imv2-AAAA-MM-DD`, con la fecha del día que terminaste.
2. Copia ahí **todos** los `.txt` que guardaste, también los `_revisar`.
3. Completa `notas.md` y ponlo en la misma carpeta.
4. Comprime la carpeta (clic derecho › *Comprimir* o *Enviar a › Carpeta comprimida*) y envía el `.zip` a tu profesor, por correo o por Google Drive.

**No envíes** fotos donde se vea la etiqueta del módulo o algún número de serie. Tampoco escribas en las notas el nombre de tu red Wi-Fi, claves ni direcciones IP.

Tu profesor convierte cada archivo con `herramientas/importar_captura_web.py` del banco. Con eso ajusta los modelos que usa FirmLab.

## Si algo falla

| Qué ves | Qué hacer |
|---|---|
| «Este navegador no puede hablar con la placa» | Usa Chrome o Edge en un computador (no en el celular). |
| Al pulsar *Conectar* no aparece la placa en la lista | Prueba otro cable USB-C (de datos) u otro puerto. En Windows espera unos segundos a que instale el controlador. |
| «La placa no responde» | Cierra la página de esptool si quedó abierta, desenchufa y vuelve a enchufar la placa, y pulsa *Conectar*. |
| «La placa tiene otro firmware» | Repite el paso 1. |
| La revisión dice «huecos» o «errores de I²C» | Repite el escenario. Si se repite, anota en `notas.md` en qué escenario y envía igual los archivos. |
| La revisión dice «saturación» en `agitar` o `golpecito` | Es normal (está en amarillo): guárdala. |
| La revisión dice «gas no válido» en un escenario de ambiente | Probablemente la placa llevaba menos de 10 min encendida: espera y repite. |
| La captura se cortó (se desconectó el cable) | Pulsa *Desconectar* y luego *Conectar*, y repite con la sesión siguiente. |

### Pedir ayuda a una IA del navegador

Copia y pega esto, completando lo que va entre corchetes:

> Estoy grabando datos de sensores con una placa ESP32-S3 (IM-V2) conectada por USB-C a un computador con
> [Windows/macOS/Linux], usando una página HTML local que usa Web Serial en [Chrome/Edge]. Seguí esta
> guía: [pega el paso donde estás]. Lo que pasa es: [describe]. El mensaje que muestra la página es:
> [copia el texto]. En el recuadro «Lo que llega de la placa» aparece: [copia las últimas líneas].
> ¿Qué puedo revisar? No puedo instalar programas de línea de comandos.

No le pidas que modifique `captura.html` ni el firmware: si algo no funciona, avisa a tu profesor.
