# IM-V2 (chip-a): hallazgos de hardware, sesión del 2026-12-17

Detalle y método en `notas/b2-hallazgos.md` (sección 2026-12-17) del banco.

| Punto | Resultado |
|---|---|
| Módulo | ESP32-S3 (QFN56) v0.2, 16 MB de flash quad y 8 MB de PSRAM octal, igual que `placas/im-v2/verificacion.json`. El diseño dice WROOM-2-N32R8V (32 MB octal). Falta la revisión de la placa (serigrafía). |
| LED RGB (LED1) | **No enciende** con ningún firmware ni nivel: el componente `imv2_led` del dueño (PWM, activo en bajo), `fijo` en 0 y en 1 y `blink`. El dueño confirma el mapa R4/G5/B6. Falta medir el ánodo con multímetro. El código correcto es el del componente (`ejemplo-led/`). |
| Relé (FXL6408 salida 1) | **Funciona**: el dueño lo escuchó con `exp rele 1 2`, sin carga. |
| VBAT_SENSE (GPIO3) | 2,119 V en el pin → ≈ 4,24 V con el divisor de 1 MΩ / 1 MΩ. |
| MISO (GPIO47) | Sigue en 0 con pull-up, sin ningún CS abajo y con cada CS abajo de a uno. Todos los CS están en alto (registros del FXL6408 0x03 = 0x05 = 0xD1). Algo lo sujeta a GND; falta medir con multímetro. |
| «Cuelgue» del FXL6408 con el BMA530 | **No es hardware.** firmlab-i2c guarda como mucho 8 handles de dispositivo, también los de direcciones que no responden. La lectura de 10 direcciones dejó a 0x44 sin lugar. |
| BMM350, comando con el PMU ocupado | Se pierde (no se encola ni corta al anterior). BR ≈ 11,97 ms, FGR ≈ 16,4 ms, NORMAL ≈ 14,5 ms. |
| BMI270, tasa | FIFO 99,174 Hz y dato listo 100,14 Hz, en la misma sesión. |
| BMI270, carga de configuración | 228,9 ms en la placa (1,60 ms por escritura de 64 bytes y 202 µs entre escrituras) frente a 201,3 ms en FirmLab. |
