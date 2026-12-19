# imv2_led: LED RGB de la IM-V2

Componente ESP-IDF para el LED RGB de la placa IM-V2 (ESP32-S3).

## Instrucciones para el agente

Tu tarea es integrar este componente en el proyecto ESP-IDF del usuario.

1. Comprueba que el proyecto es ESP-IDF 5.x con target `esp32s3`. Si usa
   Arduino u otro framework, avisa antes de adaptar nada.
2. Copia esta carpeta a `<proyecto>/components/imv2_led/` (el nombre de la
   carpeta es el nombre del componente). `example/` no se compila solo.
3. En el `CMakeLists.txt` del componente que lo use (normalmente `main/`),
   agrega `imv2_led` a `REQUIRES` o `PRIV_REQUIRES`. Si ese componente no
   declara ninguno y es `main`, no hace falta.
4. Busca conflictos antes de compilar:
   - otro uso de los GPIO 4, 5 o 6;
   - otro uso de `LEDC_TIMER_0` o de los canales LEDC 0, 1 y 2
     (backlight, buzzer, servos). Ver "Ajustes" para cambiarlos.
5. Llama a `imv2_led_init()` una vez y usa la API. No agregues lógica propia
   del proyecto dentro del componente.
6. Compila con `idf.py build`.
7. Pregunta al usuario antes de flashear: reemplaza el firmware de la placa.
8. Verifica con los ojos del usuario: compilar no prueba que el color sea
   correcto. Pídele que confirme rojo, verde, azul y apagado
   (`example/main.c` hace esa secuencia).

## API (`imv2_led.h`)

| Función | Qué hace |
|---|---|
| `imv2_led_init()` | Configura LEDC y deja el LED apagado |
| `imv2_led_set(r, g, b)` | Color fijo, 0..255 por canal |
| `imv2_led_off()` | Apaga |
| `imv2_led_blink(r, g, b, on_ms, off_ms)` | Parpadea sin bloquear |
| `imv2_led_set_brightness(n)` | Brillo máximo, 0..255 |

Todas devuelven `esp_err_t`. Antes de `init` devuelven
`ESP_ERR_INVALID_STATE`. No llamarlas desde una interrupción.

```c
#include "imv2_led.h"

ESP_ERROR_CHECK(imv2_led_init());
imv2_led_set(0, 255, 0);                    // verde fijo
imv2_led_blink(255, 0, 0, 150, 150);        // alarma roja
imv2_led_off();
```

## Hardware

| Canal | GPIO |
|---|---|
| Rojo | 4 |
| Verde | 5 |
| Azul | 6 |

Ánodo común: **el nivel bajo enciende**. Verificado en una placa IM-V2; si en
otra los colores salen invertidos (encendido cuando debería estar apagado),
compila con `IMV2_LED_ACTIVE_HIGH=1`.

## Ajustes

Valores por defecto en `imv2_led.c`: `IMV2_LED_R_GPIO`, `IMV2_LED_G_GPIO`,
`IMV2_LED_B_GPIO`, `IMV2_LED_ACTIVE_HIGH` (0), `IMV2_LED_BRIGHTNESS` (40),
`IMV2_LED_TIMER` (`LEDC_TIMER_0`), `IMV2_LED_FIRST_CHANNEL` (0).

Para cambiarlos sin editar el código, en el `CMakeLists.txt` raíz del
proyecto, después de `project(...)`:

```cmake
idf_component_get_property(led_lib imv2_led COMPONENT_LIB)
target_compile_definitions(${led_lib} PRIVATE
    IMV2_LED_TIMER=LEDC_TIMER_1
    IMV2_LED_FIRST_CHANNEL=3)
```
