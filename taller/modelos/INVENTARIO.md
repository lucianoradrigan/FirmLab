# Inventario de los modelos 3D (R.1)

Clon de FirmLab en `main` (ee8521f (origin/main de FirmLab, 2026-12-14)). Generado por `scripts/inventario.py`; los triángulos se cuentan sobre el GLB desempacado (`tools-node/desempacar.mjs`).

| Placa | Modelo | Marco | Respaldo | Tamaño | Triángulos | Materiales | Texturas | Anclas | Compresión |
|---|---|---|---|---|---|---|---|---|---|
| arduino-uno-r3 | `models/board.glb` | board | — | 91 KB | 960 | 9 | 0 | 9 | ninguna |
| esp32-s3-devkitc1 | dibujo en código: `esp32-devkitc (scene .ts)` | — | — | — | — | — | — | 6 (`parts[].anchor`) | — |
| im-v2 | `models/board.glb` | board | — | 1,570 KB | 296,527 | 38 | 0 | 20 | EXT_meshopt_compression, KHR_mesh_quantization |
| nucleo-g474re | dibujo en código: `nucleo-64 (scene .ts)` | — | — | — | — | — | — | 5 (`parts[].anchor`) | — |
| raspberry-pi-5 | `models/board-cad.glb` | board | models/board.glb | 1,745 KB | 369,865 | 27 | 0 | 16 | EXT_meshopt_compression, KHR_mesh_quantization |
| raspberry-pi-zero-2w | `models/board.glb` | board | — | 142 KB | 1,812 | 7 | 0 | 9 | ninguna |

## Licencias

- **arduino-uno-r3:** Modelo del curso (tools/board3d/uno.py), CC-BY-4.0
- **esp32-s3-devkitc1:** Dibujo en código del curso (esp32-scene.ts)
- **im-v2:** Derivado del diseño, © InertialMetrics, publicado con su autorización; todos los derechos reservados
- **nucleo-g474re:** Dibujo en código del curso (nucleo-scene.ts)
- **raspberry-pi-5:** CAD oficial © 2026 Raspberry Pi Ltd, MIT (models/LICENSE-board-cad.txt); respaldo: modelo del curso
- **raspberry-pi-zero-2w:** Modelo del curso (tools/board3d/rpi.py)

## arduino-uno-r3

- SHA-256 (16): `658416cedeefe25d`; caja: [74.93, 12.5, 53.34] mm; nodos: 78; extras: `{"units": "mm", "width": 68.58, "height": 53.34}`
- Nodos `part:*` (18): `part:atmega16u2`, `part:atmega328p`, `part:crystal`, `part:dc-jack`, `part:header-ANALOG`, `part:header-DIGITAL0`, `part:header-DIGITAL8`, `part:header-ICSP`, `part:header-POWER`, `part:led-l`, `part:led-on`, `part:led-rx`, `part:led-tx`, `part:pcb`, `part:regulator`, `part:reset`, `part:socket`, `part:usb`
- Anclas y lo que encienden (`extras.lights`), que el explorador y el resaltado usan:
  - `anchor:usb-b` en (-32.52, 10.90, -11.27) → `part:usb`
  - `anchor:dc-jack` en (-29.09, 10.90, 18.23) → `part:dc-jack`
  - `anchor:atmega328p` en (13.11, 6.40, 11.03) → `part:atmega328p`
  - `anchor:atmega16u2` en (-12.59, 0.90, -13.37) → `part:atmega16u2`
  - `anchor:led-l` en (-7.29, 0.60, -18.67) → `part:led-l`
  - `anchor:reset-button` en (-28.09, 3.20, -21.67) → `part:reset`
  - `anchor:shield-headers` en (22.86, 8.50, -24.13) → `part:header-DIGITAL0`, `part:header-DIGITAL8`
  - `anchor:power-header` en (2.54, 8.50, 24.13) → `part:header-POWER`, `part:header-ANALOG`
  - `anchor:icsp` en (30.48, 8.50, 1.27) → `part:header-ICSP`

## esp32-s3-devkitc1

Dibujado en código. Partes y anclas (mm) de `board.json`:
- `usb`: [-33, 3.3, -6]
- `buttons`: [-27.8, 2.4, 8.6]
- `rgb`: [3, 1.2, 6.2]
- `module`: [16, 4.2, -2]
- `antenna`: [31.8, 1, 1]
- `headers`: [-11.14, 0.6, 11.4]

## im-v2

- SHA-256 (16): `4dbdee73fbf956a3`; caja: [100.776, 19.931, 86.023] mm; nodos: 574; extras: `{"units": "mm", "frame": "board", "width": 90.17, "height": 84.969}`
- Nodos `part:*` (0): ninguno (la IM-V2 nombra sus componentes `<huella>:<referencia>`)
- Anclas y lo que encienden (`extras.lights`), que el explorador y el resaltado usan:
  - `anchor:imv2-esp32` en (37.50, 3.40, 0.50) → `XCVR_ESP32-S3-WROOM-2-N32R8V:U1`
  - `anchor:imv2-usbc` en (29.50, 3.30, -39.70) → `AMPHENOL_12402012E212A:J1`
  - `anchor:imv2-botones` en (43.90, 1.40, 13.70) → `SW_EVQ-P7A01P:SW2`
  - `anchor:imv2-rgb` en (42.20, 2.70, -17.20) → `2828_PLCC-6_LED_BRA:LED1`
  - `anchor:imv2-imu` en (30.60, 1.00, 15.80) → `BGA6N40P3X2_120X80X59:A1`, `XDCR_BMI270:U11`
  - `anchor:imv2-bmm350` en (32.40, 0.60, 29.80) → `BGA9_BMM350_BOS:U3`
  - `anchor:imv2-bme688` en (42.50, 1.10, 29.40) → `IC_BME688:U4`
  - `anchor:imv2-mic` en (32.40, 1.10, -14.70) → `MIC_ICS-40618:MK1`
  - `anchor:imv2-lora` en (4.50, 1.90, 28.00) → `1909763-1:J6`, `XCVR_RFM95W-868S2:U6`
  - `anchor:imv2-microsd` en (27.30, -3.20, 34.90) → `GCT_MEM2067-02-180-00-A_REVB:J3`
  - `anchor:imv2-ethernet` en (1.50, 15.50, -31.40) → `CONN12_ARJM11B1-009-AB-EW2_ABR:J12`
  - `anchor:imv2-rs485` en (-40.20, 14.40, -11.00) → `AMPHENOL_LD09P13A4GX00LF:J7`
  - `anchor:imv2-rele` en (-25.10, 15.80, 24.90) → `PHOENIX_1792876:J5`, `J105D1C_CRS:K1`
  - `anchor:imv2-termocupla` en (39.50, 13.20, 21.60) → `CONN_1984963:J4`
  - `anchor:imv2-celda` en (-32.60, 7.10, 11.50) → `RU_24_ADI:U14`, `B4B-XH-A(LF)(SN):J17`
  - `anchor:imv2-vibracion` en (1.90, 1.00, -0.70) → `CP_32_26-L:U15`
  - `anchor:imv2-expansor` en (28.60, 0.70, 24.70) → `QFN40P260X180X55-16N:U13`
  - `anchor:imv2-conectores` en (-15.30, 7.10, -2.00) → `B4B-XH-A(LF)(SN):J8`, `B4B-XH-A(LF)(SN):J9`, `B4B-XH-A(LF)(SN):J16`
  - `anchor:imv2-bateria` en (17.40, 5.30, -36.10) → `CONN_S2B-PH-K-S_JST:J2`
  - `anchor:imv2-alimentacion` en (-19.10, 13.20, -34.20) → `694108106102:J11`, `CONN_1984963:J10`

## nucleo-g474re

Dibujado en código. Partes y anclas (mm) de `board.json`:
- `stlink`: [-37.5, 2.5, 0]
- `user-button`: [-12, 2, -10]
- `user-led`: [-11, 0.8, 16]
- `mcu`: [17, 1.6, 0]
- `arduino`: [12, 4.2, 27.5]

## raspberry-pi-5

- SHA-256 (16): `cd34988e2fe4dd95`; caja: [88.5, 18.977, 57.628] mm; nodos: 60; extras: `{"units": "mm", "width": 85, "height": 56, "frame": "board", "source": "RP-010082-CA-1 rpi-5b_with_graphics.step", "sourceSha256": "625683b44669593fbeba2fecb9b3555b7e5a16c846c7fde0eab505c66478b3e0"}`
- Nodos `part:*` (22): `part:battery`, `part:bcm2712`, `part:board`, `part:cam0`, `part:cam1`, `part:ethernet`, `part:fan`, `part:hdmi0`, `part:hdmi1`, `part:header-J8`, `part:leds`, `part:microsd`, `part:pcb`, `part:pcie`, `part:poe`, `part:power-button`, `part:ram`, `part:uart`, `part:usb-a-lower`, `part:usb-a-upper`, `part:usb-c`, `part:wireless`
- Anclas y lo que encienden (`extras.lights`), que el explorador y el resaltado usan:
  - `anchor:bcm2712` en (-9.35, 2.35, 5.25) → `part:bcm2712`
  - `anchor:gpio40` en (-10.00, 8.57, -24.50) → `part:header-J8`
  - `anchor:pi5-power` en (-31.30, 3.29, 25.53) → `part:usb-c`
  - `anchor:pi5-ram` en (16.00, 1.23, -7.10) → `part:ram`
  - `anchor:pi5-usb` en (36.74, 16.22, -1.00) → `part:usb-a-lower`
  - `anchor:pi5-ethernet` en (34.75, 13.33, 17.75) → `part:ethernet`
  - `anchor:pi5-hdmi` en (-16.70, 3.38, 25.38) → `part:hdmi0`
  - `anchor:pi5-pcie` en (-39.92, 3.33, -2.00) → `part:pcie`
  - `anchor:pi5-mipi` en (6.50, 3.33, 19.50) → `part:cam0`
  - `anchor:pi5-fan` en (24.70, 4.33, -24.00) → `part:fan`
  - `anchor:pi5-rtc` en (-23.50, 4.33, 22.80) → `part:battery`
  - `anchor:pi5-uart` en (-10.00, 3.03, 23.17) → `part:uart`
  - `anchor:pi5-button` en (-41.25, 3.33, 9.60) → `part:power-button`
  - `anchor:pi5-leds` en (-41.60, 1.03, 14.70) → `part:leds`
  - `anchor:pi5-wireless` en (-30.20, 1.73, -14.70) → `part:wireless`
  - `anchor:pi5-microsd` en (-36.06, -2.40, 0.64) → `part:microsd`

## raspberry-pi-zero-2w

- SHA-256 (16): `bb9d743b2867c754`; caja: [66.6, 4.8, 31.0] mm; nodos: 67; extras: `{"units": "mm", "width": 65, "height": 30}`
- Nodos `part:*` (9): `part:csi`, `part:led`, `part:microsd`, `part:mini-hdmi`, `part:pcb`, `part:rp3a0`, `part:usb-data`, `part:usb-power`, `part:wireless`
- Anclas y lo que encienden (`extras.lights`), que el explorador y el resaltado usan:
  - `anchor:rp3a0` en (-5.35, 1.20, -0.25) → `part:rp3a0`
  - `anchor:gpio40` en (0.00, 0.20, -11.50) → `pad:J8:1`, `pad:J8:2`, `pad:J8:3`, `pad:J8:4`, `pad:J8:5`, `pad:J8:6`, `pad:J8:7`, `pad:J8:8`, `pad:J8:9`, `pad:J8:10`, `pad:J8:11`, `pad:J8:12`, `pad:J8:13`, `pad:J8:14`, `pad:J8:15`, `pad:J8:16`, `pad:J8:17`, `pad:J8:18`, `pad:J8:19`, `pad:J8:20`, `pad:J8:21`, `pad:J8:22`, `pad:J8:23`, `pad:J8:24`, `pad:J8:25`, `pad:J8:26`, `pad:J8:27`, `pad:J8:28`, `pad:J8:29`, `pad:J8:30`, `pad:J8:31`, `pad:J8:32`, `pad:J8:33`, `pad:J8:34`, `pad:J8:35`, `pad:J8:36`, `pad:J8:37`, `pad:J8:38`, `pad:J8:39`, `pad:J8:40`
  - `anchor:zero-power` en (21.50, 2.80, 13.20) → `part:usb-power`
  - `anchor:zero-usb` en (8.90, 2.80, 13.20) → `part:usb-data`
  - `anchor:zero-hdmi` en (-20.10, 3.20, 12.20) → `part:mini-hdmi`
  - `anchor:zero-csi` en (30.60, 1.20, -1.15) → `part:csi`
  - `anchor:zero-microsd` en (-26.80, 1.40, -2.95) → `part:microsd`
  - `anchor:zero-wireless` en (11.15, 1.40, 0.10) → `part:wireless`
  - `anchor:zero-led` en (20.50, 0.60, 4.60) → `part:led`
