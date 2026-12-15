# Fidelidad de la simulación de sensores (Etapa 18)

*Para docentes.* FirmLab no tiene los chips: simula sus registros. Desde la Etapa 18 también simula
**cuánto tardan** las cosas, con los tiempos que se midieron en una placa real. Así, un driver que
no espera falla en FirmLab como falla en la placa, y el registro de transacciones I²C muestra por qué.

Los tiempos fueron medidos por Luciano Radrigan en una IM-V2 de InertialMetrics. Licencia
CC-BY-4.0 (decisión D3). Están en `packs/components/<sensor>/timing/chip-a.json`.

## Qué se simula con tiempos reales

Con **Tiempos reales** (el modo por defecto en los labs guiados y en Proyectos, decisión D6):

| Sensor | Qué hace el modelo | Tiempo medido (mediana) |
|---|---|---|
| BME688 | Después del reinicio responde su dirección, pero lee 0 hasta volver | 0,22 ms |
| BME688 | La medición forzada: `measuring` mientras tanto, después `new_data_0`. Si se lee antes, quedan los datos de la medición anterior | 16,1 ms sin calefactor; 118,9 ms con 300 °C durante 100 ms (escala con `gas_wait`) |
| BME688 | La primera medición con calefactor después de un reinicio trae `heat_stab_r = 0` | — |
| BMI270 | No reconoce su dirección (NACK) después del reinicio | 1,8 ms |
| BMI270 | `INTERNAL_STATUS` vale 0 hasta aceptar el archivo de configuración | 9,8 ms |
| BMI270 | El primer dato del acelerómetro y del giroscopio después de encenderlos; luego, uno por período. `drdy` se borra al leer los datos | 44,1 ms, 54,3 ms y 10,0 ms a 100 Hz |
| BMM350 | NACK después del reinicio | 2,05 ms |
| BMM350 | Una palabra de la OTP está lista (`cmd_done`) | 0,27 ms |
| BMM350 | La PMU queda ocupada después de un *bit reset* o de un *flux guide reset*: un comando enviado mientras tanto se pierde | 12,5 ms y 16,7 ms |
| BMM350 | El primer `drdy` en modo normal; luego, uno por período, que se borra al leer | 18,1 ms y 10,0 ms a 100 Hz |
| Todos | Cada transacción I²C cuesta su tiempo en el bus: 10 bits (inicio y dirección), 9 por byte y 1 de parada, a la velocidad que configuró el programa | 100 o 400 kHz |

Con **Tiempos ideales** todo ocurre al instante, como antes de la Etapa 18. Sirve para comparar.

## Qué no se simula

- **Clock stretching, arbitraje ni ruido eléctrico.** El bus es ideal: solo cuenta los bits.
- **Los huecos del controlador entre transacciones.** En la placa, la ESP32 tarda un poco entre una
  transacción y la siguiente. Por eso la subida del archivo del BMI270 dura 203 ms en FirmLab y 229 ms
  en la placa: es el único paso con veredicto «aceptable».
- **La variación entre chips y entre temperaturas.** Por defecto se usa la mediana. Con una semilla,
  cada paso dura un valor entre p10 y p90 (`timingContext({ seed })` en sim-core), pero la interfaz no
  la usa todavía.
- **Otros chips.** El FXL6408 responde al instante: no tiene esperas propias, solo las del bus. Los
  modelos sin medir (MPU-6050, TMP102, MCP3008) no tienen tiempos.
- **avr8js:** el bus no cobra ciclos, porque el TWI de avr8js completa cada byte al instante; el reloj
  sí son los ciclos de la CPU.
- **QEMU y Renode:** no usan estos modelos (la ESP32 en QEMU no tiene I²C).

## Cómo se midió

El banco de pruebas (`firmlab-banco`, herramienta `resumir_tiempos.py`) repitió cada paso 10 veces en
la IM-V2, con I²C a 400 kHz. Para cada paso guardó:

- la mediana;
- p10 y p90 (interpolación lineal);
- si el chip da NACK durante el paso;
- si el dato listo se borra al leer.

El formato es el 2 del contrato banco–plataforma (§5.6) y se valida con `SensorTimingSchema`
(pack-schema).

## Qué tan cerca está (veredicto D2)

La prueba `apps/web/src/features/sensors/timing-fidelity.test.ts` repite cada paso en la simulación
con las mismas transacciones que el banco. Busca el final mirando el modelo cada 5 µs: las medianas
del banco ya incluyen una vez la latencia de su propio sondeo, y no hay que sumarla otra vez.

Criterio D2 para tiempos: **bueno** si queda dentro de ±10 %; **aceptable** dentro de ±25 %.

| Sensor | Paso | Medido (ms) | Simulado (ms) | Diferencia | Veredicto |
|---|---|---|---|---|---|
| bme688 | reset_a_respuesta | 0,223 | 0,225 | +0,9 % | bueno |
| bme688 | medicion_forzada_sin_calentador | 16,068 | 16,070 | 0,0 % | bueno |
| bme688 | medicion_forzada_con_calentador | 118,86 | 118,860 | 0,0 % | bueno |
| bmi270 | reset_a_respuesta | 1,816 | 1,820 | +0,2 % | bueno |
| bmi270 | subida_config | 228,845 | 202,880 | −11,3 % | aceptable |
| bmi270 | init_ok | 9,779 | 9,780 | 0,0 % | bueno |
| bmi270 | primer_dato_acc | 44,113 | 44,188 | +0,2 % | bueno |
| bmi270 | primer_dato_gyr | 54,258 | 54,332 | +0,1 % | bueno |
| bmi270 | primer_giro_distinto_de_0 | 54,571 | 54,332 | −0,4 % | bueno |
| bmi270 | periodo_drdy | 9,986 | 9,986 | 0,0 % | bueno |
| bmm350 | reset_a_respuesta | 2,051 | 2,048 | −0,2 % | bueno |
| bmm350 | otp_palabra | 0,269 | 0,270 | +0,4 % | bueno |
| bmm350 | bit_reset | 12,495 | 12,495 | 0,0 % | bueno |
| bmm350 | flux_guide_reset | 16,741 | 16,740 | 0,0 % | bueno |
| bmm350 | normal_a_drdy | 18,067 | 18,065 | 0,0 % | bueno |
| bmm350 | periodo_drdy | 9,955 | 9,955 | 0,0 % | bueno |

Casi todos coinciden porque el modelo usa la mediana medida. La prueba asegura que **siga siendo así**
cuando se cambie el modelo. Los pasos que salen de una cuenta son:

- con calefactor: la medición sin calefactor, más `gas_wait` y el resto medido;
- la subida del archivo: el tiempo de los bits;
- los períodos: escalados por el ODR.

Esos pasos son los que realmente ponen a prueba el modelo.

## Las pruebas doradas

El mismo driver se prueba con sus esperas y sin ellas:

| Motor | Con esperas (modo real) | Sin esperas (modo real) | Modo ideal |
|---|---|---|---|
| WebAssembly (drivers en C de los bloques) | BME688, BMI270 y BMM350 leen bien | `bme688-no-wait`: la primera lectura sale de registros vacíos y luego cada lectura llega con una medición de atraso. `bmi270-no-wait`: NACK durante el reinicio y el arranque falla | Las dos versiones leen bien |
| avr8js (sketch de oro con los cuatro bloques) | Todos arrancan y leen; el BME688 se sondea mientras mide | — (haría falta compilar con `make uno-gold`) | Todos leen, sin sondeos |
| Pyodide (Python con smbus2) | El bloque `bme688-smbus` lee bien; la medición dura 119 ms en `time.monotonic()` | Una lectura sin esperar da `[0, 0, 0]`; leer el BMI270 durante el reinicio da `OSError 121` | Todo al instante |

Los labs SEN-01…05 y RPI-BME tienen un paso sobre esperar el dato. Su comprobación automática
exige **Tiempos reales**.
