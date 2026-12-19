# Fidelidad de la simulación frente al hardware

FirmLab es una plataforma de **simulación**. Lo que importa es que un driver o un programa que
funciona en el simulador funcione igual en la placa, y que uno que falla en la placa también
falle en el simulador. Este documento compara lo que el banco **midió** en un chip real con lo que
hacen hoy los modelos de registros de `packages/sim-core/src/sensors/` (FirmLab `main`, cf5375d).
Los números están en `sensores/<sensor>/tiempos/<chip>.json`: 10 repeticiones por paso, con una
dispersión de decenas de µs.

Placa: IM-V2, chip-a, 2026-12-14. Método: `firmware/diagnostico`, comando `tiempos`, bus I²C a
400 kHz, sondeando el registro cada ~0,1 ms.

## Lo que el simulador ya hace igual que el chip

- **BME688:** el driver de sim-core compensa la temperatura, la presión, la humedad y el gas igual que la placa.
  Con la calibración real (`calibracion/chip-a.json`) da 0 diferencias en 60 mediciones (B.4).
- **BMM350:** la compensación desde la OTP coincide con la placa hasta 0,0015 µT en 30 149 muestras (B.4).
  Los dos bytes de relleno de cada lectura I²C también están modelados.
- **BMI270:** se exige cargar el archivo de configuración entero, con el ahorro avanzado apagado.
- **Valores:** los modelos de sensor (`models/`) dan ruido, deriva y capturas reales.

## Lo que el simulador hace al instante y el chip no

| Sensor | Paso | Chip real (mediana) | sim-core hoy | Qué pasa si no se modela |
|---|---|---|---|---|
| BMI270 | Reinicio (0x7E = 0xB6) → responde | **1,82 ms**; antes, **NACK** (9–10 lecturas fallidas) | responde al instante | Un driver que lee CHIP_ID justo después del reinicio funciona en FirmLab y en la placa da error de bus. Le pasó al bloque de FirmLab (`firmware/bloques/CAMBIOS.md`) |
| BMI270 | INIT_CTRL = 1 → INTERNAL_STATUS = init_ok | **9,8 ms**; antes lee 0x00 | 0x01 al instante | Un driver que no espera o no revisa el estado pasa en FirmLab y en la placa queda sin inicializar |
| BMI270 | Encendido (PWR_CTRL) → primer dato | acelerómetro **44 ms**, giro **54 ms**; antes, STATUS sin drdy y los datos en 0 | datos y drdy al instante | La primera lectura real da 0 en el giro (se vio en B.2); en FirmLab da el valor fijado |
| BMI270 | drdy | se borra al leer los datos y vuelve cada período (**9,99 ms** a 100 Hz) | siempre en 1 | Un programa que lee más rápido que la ODR recibe datos repetidos en la placa; en FirmLab no lo nota |
| BMM350 | Reinicio → responde | **2,05 ms**; antes, **NACK** (11 lecturas) | al instante | Como el BMI270 |
| BMM350 | Leer una palabra de la OTP (cmd_done) | **0,27 ms** | al instante | Pocas consecuencias: los drivers sondean cmd_done |
| BMM350 | Reinicio de bit / flux guide reset (PMU ocupado) | **12,5 ms / 16,7 ms** | al instante | Un driver sin esperas manda la orden siguiente con el chip ocupado |
| BMM350 | Modo normal → primer drdy | **18,1 ms** | al instante | Como el BMI270 |
| BMM350 | drdy | se borra al leer; período **9,96 ms** a 100 Hz | — | Como el BMI270 |
| BME688 | Reinicio → responde | **0,22 ms** | al instante | Pocas consecuencias |
| BME688 | Medición forzada → new_data | **118,9 ms** con calefactor (300 °C, 100 ms), **16,1 ms** sin él (os_t ×2, os_p ×4, os_h ×1) | al instante | Un driver que lee sin esperar new_data recibe en la placa la medición **anterior**; en FirmLab, la nueva. El bloque de FirmLab ya advierte que este error no se nota en el monitor serie |
| BME688 | Primera medición tras el init | `heat_stab_r` = **0** (después 1) | siempre 1 | El primer gas real no es válido; en FirmLab sí |

Frecuencias reales (de las capturas largas): BMI270 a «100 Hz» da 99,17 Hz por la FIFO en 20 min,
pero 100,15 Hz por drdy en este ensayo corto; a «400 Hz», 396,7 Hz. BMM350 a «25 Hz» da 25,12 Hz
y a «100 Hz», 100,4 Hz. Que el BMI270 no dé lo mismo por la FIFO y por drdy (1 %) es una
**pregunta abierta**: hay que medirlo por los dos caminos en la misma sesión.

## Qué necesita sim-core para imitarlo (propuesta para la Parte C)

1. **Un reloj en los dispositivos.** Hoy `RegisterDevice` no sabe cuánto tiempo pasó. El motor que
   lo maneja (el emulador, o el driver en WebAssembly con su `delay_ms`) tendría que pasarle el
   tiempo simulado: por ejemplo, `tick(us)` o un `now()` inyectado. Así cada modelo decide cuándo
   un paso está listo.
2. **NACK.** `I2cDevice.begin()` no devuelve nada, así que un chip no puede dejar de contestar. Con
   `begin(): boolean` (ACK o NACK), el BMI270 y el BMM350 pueden no responder durante ~2 ms tras
   un reinicio, como los reales.
3. **Estados con tiempo**, con los números de `tiempos/<chip>.json`:
   - BMI270: INTERNAL_STATUS en 0x00 hasta 9,8 ms después de INIT_CTRL = 1;
   - BMI270: drdy y datos desde 44 ms (acelerómetro) y 54 ms (giro) tras PWR_CTRL;
   - BMM350: PMU ocupado 12,5 ms tras un reinicio de bit y 16,7 ms tras un flux guide reset; primer drdy 18 ms tras el modo normal;
   - BME688: new_data después de la duración de la medición, con `heat_stab_r` en 0 la primera vez.
4. **drdy que se borra al leer** y vuelve con la ODR real del chip.
5. **Pruebas que lo fijen:** un driver «sin esperas» tiene que fallar en sim-core igual que en la
   placa, y el bloque de FirmLab (con sus esperas) tiene que pasar. Los casos están en la tabla de arriba.

Qué conviene tomar del chip y qué de la hoja de datos: los tiempos de esta tabla son de **un**
chip. La Parte C puede usarlos como valor por omisión. Si un lab quiere enseñar el peor caso, el
máximo de la hoja de datos.

## Cómo medir otra placa

```
python3 -I herramientas/compilar.py --firmware diagnostico --placa <id> --flashear --puerto <puerto>
docker run … banco-py:1 python -I herramientas/diagnostico.py --placa <id> --puerto <puerto> \
    --limite 120 --salida crudo/<id>/diagnostico/tiempos.log tiempos
docker run … banco-py:1 python -I herramientas/resumir_tiempos.py crudo/<id>/diagnostico/tiempos.log --placa <id> --chip chip-<letra>
```
