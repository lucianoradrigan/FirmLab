# Registro de cambios

*English: [CHANGELOG.md](CHANGELOG.md).* Las versiones siguen [semver](https://semver.org/lang/es/);
`make release VERSION=x.y.z` arma los archivos de una versión en local (no publica nada).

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
Arduino Uno, Raspberry Pi): ver [PLAN.md](PLAN.md) §3 y §5.
