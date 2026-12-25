# Correcciones a los labs del handbook

El handbook (`packs/courses/firmware-v9`) es la fuente del curso y no se edita desde aquí. Cuando un programa
suyo no compila, la versión corregida del archivo va en esta carpeta, con la misma ruta: `<lab>/<archivo>`. La
guía muestra esa versión y `make handbook-idf` la compila. Cuando el handbook se corrija, se borra.

| Archivo | Qué cambia | Por qué |
|---|---|---|
| `ESP-25/main/main.c` | `uart_set_pin()` con 5 argumentos, no 7 | En ESP‑IDF 5.5.5 recibe el puerto, TX, RX, RTS y CTS (`driver/uart.h`) |
