# Despliegue en un servidor de la universidad (Etapa 8)

La guía completa en un servidor: la web compilada, la revisión de KiCad, la compilación y emulación del código de los alumnos y, si se quiere, el asistente y el login institucional. Todo con Docker y `make`, configurado en un solo archivo.

```
make bootstrap       # una vez, con Internet: imágenes, dependencias y toolchains
make deploy-build    # compila la web (apps/web/dist)
make deploy-config   # crea .env.deploy; edítalo y vuelve a correrlo hasta que no marque problemas
make deploy-up       # levanta todo y lo prueba a través del proxy
```

**Usa siempre `make`, no `docker compose` directo.** El Makefile exporta el UID, la ruta del repo y el grupo del socket de Docker. Sin esas variables, compose recrea el runner sin acceso a Docker. `make deploy-check` lo detecta («runner con Docker e imágenes»).

## Qué corre

```
alumnos ──HTTPS──▶ proxy (Caddy 2.11.9) ──┬─ /              apps/web/dist (archivos estáticos)
                   │ TLS, cabeceras,       ├─ /api/build, /api/runner, /api/emulate (WebSocket) ─▶ runner
                   │ login (opcional)      ├─ /api/assistant/chat (SSE, sin buffer) ─▶ api ─▶ ollama (red sin Internet)
                   ▼                       └─ /api/*  (KiCad, piezas; ZIP hasta 25 MB) ─▶ api
             oauth2-proxy (AUTH=oidc) ──▶ proveedor OIDC de la universidad
```

| Servicio | Imagen | Perfil | Notas |
|---|---|---|---|
| `proxy` | `caddy:2.11.9` | `deploy` | El único que escucha hacia fuera (`BIND_ADDRESS`, `HTTP_PORT`, `HTTPS_PORT`). Corre sin root |
| `api` | `firmlab/kicad-worker:dev` | `deploy` | KiCad 10 y el asistente. Solo en 127.0.0.1:8000 |
| `runner` | `firmlab/runner:dev` | `deploy` | Tiene el socket de Docker: lanza un contenedor sin red y con cuotas por compilación o emulación. Solo en 127.0.0.1:8001 |
| `ollama` | `ollama/ollama:0.40.13` | `ollama` (`ASSISTANT=on`) | Solo en la red interna `llm` |
| `oauth2-proxy` | `quay.io/oauth2-proxy/oauth2-proxy:v7.15.6` | `auth` (`AUTH=oidc`) | Habla con el proveedor OIDC |

Los servicios se reinician solos (`RESTART=unless-stopped`) y sus registros rotan: 5 archivos de 10 MB por servicio.

## Configuración (`.env.deploy`)

`make deploy-config` crea el archivo desde `.env.deploy.example`, con permisos 600 y un secreto de sesión nuevo, y revisa que lo escrito tenga sentido. Cada variable está comentada en el ejemplo. Las decisiones principales:

**Dirección y TLS (`TLS_MODE`)**

| Caso | Configuración |
|---|---|
| Nombre público con 80/443 abiertos | `SITE_ADDRESS=embedded.ejemplo.cl`, `PUBLIC_URL=https://embedded.ejemplo.cl`, `TLS_MODE=acme`, `ACME_EMAIL=…`. Caddy obtiene y renueva el certificado |
| Certificado de la universidad | `TLS_MODE=files`, con `cert.pem` (cadena completa) y `key.pem` en `infra/deploy/certs/` (no se versionan) |
| Intranet sin certificado público | `TLS_MODE=internal`. Caddy crea su propia CA; `make deploy-ca` muestra el `root.crt` que hay que instalar en los equipos del laboratorio |
| Detrás del proxy de la universidad, que ya termina TLS | `SITE_ADDRESS=http://:80`, `TLS_MODE=off`, `TRUSTED_PROXIES=private_ranges` (o su IP). Ese proxy debe dejar pasar WebSocket (`/api/emulate`) y no almacenar las respuestas SSE (`/api/assistant/chat`) |

Con puertos no estándar, escribe el puerto en `SITE_ADDRESS` y en `PUBLIC_URL` (`localhost:8443`, `https://localhost:8443`). Caddy redirige HTTP a HTTPS sin poner el puerto, así que en ese caso hay que entrar directo por `https://…:8443`.

**Login institucional (`AUTH=oidc`)**

Registra una aplicación OIDC en el proveedor de la universidad con la URL de retorno `<PUBLIC_URL>/oauth2/callback`, y completa:

| Proveedor | `OIDC_ISSUER_URL` |
|---|---|
| Google Workspace | `https://accounts.google.com` |
| Microsoft Entra ID | `https://login.microsoftonline.com/<tenant-id>/v2.0` |
| Keycloak (o un SSO SAML con puente OIDC) | `https://sso.ejemplo.cl/realms/<realm>` |

Además: `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `AUTH_EMAIL_DOMAINS` (por ejemplo `alumnos.ejemplo.cl,ejemplo.cl`) y `AUTH_REDIRECT_DOMAINS` (el nombre del sitio).

- Con login, **todo** pasa por él: las páginas, el API, el runner, el WebSocket del emulador y el asistente.
- La sesión dura `AUTH_SESSION` (7 días por defecto); `/oauth2/sign_out` la cierra.
- La guía no guarda cuentas: el login solo decide quién entra. Cada servicio recibe el correo del alumno en `X-Auth-Request-Email`, pero no lo usa ni lo guarda.

**Placas agregadas desde la web (`BOARDS_EDITORS`)**

El asistente `#/boards/new` puede guardar placas en el servidor. Quién puede hacerlo (y quitarlas):

| Valor | Quién |
|---|---|
| `off` (el del ejemplo) | Nadie: el asistente solo descarga el kit; las placas se agregan como packs en git |
| `docentes,admins` | Solo quienes tengan uno de esos grupos en el login (exige `AUTH=oidc`) |
| `open` | Cualquiera que entre (solo tiene sentido con login, y `make deploy-config` lo rechaza sin él) |

Los grupos llegan del proveedor en el claim `OIDC_GROUPS_CLAIM` (`groups` por defecto; en Entra ID hay que activar el claim de grupos en el registro de la aplicación, en Keycloak un *mapper* de grupos, y a veces agregar un scope en `OIDC_SCOPE`). oauth2-proxy los pasa al API en `X-Auth-Request-Groups`; Caddy borra esa cabecera (y las demás `X-Auth-Request-*`) si la manda el navegador. Las placas se guardan en `.cache/boards/` y entran en `make backup`. El formato y los límites del kit están en [board-kit.md](board-kit.md).

**Asistente (`ASSISTANT=on`)**

Antes de activarlo: `make assistant-models` (una vez, con Internet) y `make assistant-index`. Ver [asistente.md](asistente.md). En CPU, cada respuesta tarda 30–70 s y se atiende una a la vez. Para un curso entero hace falta GPU: `LLM_BACKEND=nvidia` (o `amd`, `vulkan`, `native`), ver «Modos de backend» en [asistente.md](asistente.md); `make doctor` dice qué tiene el servidor.

## Capacidad

Cada compilación usa hasta 2 CPU y 3 GB de RAM; cada emulación, 1 CPU y 768 MB en ESP32, y hasta 2 CPU y 1 GB en STM32 (los presets de servidor fijan 1: `RUNNER_EMULATOR_CPUS`). Los límites por defecto (`RUNNER_BUILD_SLOTS=2`, `RUNNER_BUILD_QUEUE=12`, `RUNNER_EMULATOR_SLOTS=4`) caben en un servidor de 8 núcleos y 16 GB. Cuando la cola está llena, el alumno ve «Hay muchas compilaciones en cola» en lugar de esperar sin aviso.

Desde la Etapa 12 hay tamaños con capacidad medida (`DEPLOY_PRESET` = small, medium, large), `make deploy-doctor` y una prueba de carga: ver [servidor.md](servidor.md). Medido: las imágenes y toolchains ocupan unos 10 GB y los modelos del asistente unos 7 GB.

La primera compilación de cada lab llena la caché de PlatformIO (`.cache/platformio`) y puede tardar varios minutos. Conviene compilar cada lab una vez antes de la clase: el panel «Emulado» o `make fw LAB=…`.

## Seguridad

- **El runner tiene el socket de Docker, que equivale a root en el servidor.** Por eso:
  - escucha solo en 127.0.0.1;
  - acepta solo fuentes `.c/.cpp/.h` chicas;
  - cada trabajo corre en un contenedor sin red, con límites de CPU, memoria, procesos y tiempo, y con el UID del usuario.
  - Aun así, conviene una **máquina virtual dedicada** al curso.
- **Cabeceras del proxy:**
  - HSTS, `nosniff`, `Referrer-Policy` y `Permissions-Policy` (micrófono, USB y Web Serial solo para la propia guía).
  - CSP estricta: todo del mismo origen y ningún script en línea.
  - La documentación interactiva de las APIs (`/api/docs`, `/api/runner/docs`) no se publica.
- **El API** revisa los ZIP de KiCad: tamaño, cantidad de archivos y rutas. El proxy corta en 25 MB.
- **El asistente** no tiene salida a Internet.
- **Actualizaciones:** las imágenes están fijadas por versión. Para actualizar Caddy, oauth2-proxy u Ollama, cambia la versión en `infra/compose.yaml` y corre `make deploy-up`.

## Respaldos

Lo único que vive solo en el servidor, y entra en `make backup`:

- `.env.deploy` y `infra/deploy/certs/`;
- los certificados de Caddy y su CA interna (`.cache/deploy/caddy-data`): si se pierde la CA, hay que reinstalarla en los equipos del laboratorio;
- el índice del asistente (`.cache/assistant`), que tarda unos 30 min en rehacerse en CPU;
- las placas agregadas desde la web (`.cache/boards`);
- con `BACKUP_MODELS=1`, también los modelos (~7 GB; se pueden volver a bajar).

**El progreso de los alumnos no está en el servidor:** vive en el navegador de cada uno. Los firmwares compilados se borran a la hora. Todo lo demás está en git o se vuelve a bajar con `make bootstrap`.

Cada respaldo es un `.tar.gz` con su `.sha256`, en `BACKUP_DIR` (mejor otro disco), y se guardan los últimos `BACKUP_KEEP`. Respaldo diario con cron, desde la carpeta del repo:

```
15 3 * * *  cd /srv/firmlab && make -s backup >> .cache/backups/backup.log 2>&1
```

Para restaurar (en este servidor o en uno nuevo, con el repo clonado y `make bootstrap` hecho):

```
make deploy-down
make restore FILE=/ruta/firmlab-AAAAMMDD-HHMMSS.tar.gz   # comprueba la suma antes de tocar nada
make deploy-up
```

## Operación

| Tarea | Comando |
|---|---|
| Estado y registros | `make deploy-status`, `make deploy-logs` |
| Probar desde fuera | `make deploy-check` (página, caché, CSP, HSTS, API, runner con Docker, WebSocket, asistente) |
| Actualizar el curso | `git pull && make deploy-build && make deploy-up`; si cambió el contenido, también `make assistant-index` |
| Bajar todo | `make deploy-down` |
| Probar el login sin la universidad | `make deploy-test-auth`: proveedor OIDC falso, flujo completo, cierre de sesión y dominio rechazado |

## Verificación (2026-12-05)

En este equipo, con `TLS_MODE=internal` en `https://localhost:8443` y `ASSISTANT=on`:

- **Configuración:** el Caddyfile es válido en las cuatro variantes (`acme`/`oidc`, `internal`, `files`, `off`).
- **`make deploy-check`:** 13/13 comprobaciones.
- **`make deploy-test-auth`:** 13/13:
  - sin sesión, la guía, el API y el WebSocket redirigen al login;
  - el flujo OIDC vuelve a la página pedida;
  - con sesión responden la guía, el API, el runner y el WebSocket;
  - la cookie es segura y HttpOnly;
  - cerrar sesión funciona;
  - un correo de otro dominio recibe 403.
- **Chrome a través del proxy:**
  - la lección 02 compila y emula por `wss://` a 1280 y 390 px;
  - el asistente responde con citas (60 s);
  - la teoría con fórmulas, el visor 3D, la hoja de datos, el chequeo de KiCad y el editor de código cargan sin errores de consola, con la CSP activa.
- **Respaldos:** un respaldo restaurado en otra carpeta es idéntico. Se rechazan un archivo alterado (la suma no coincide) y uno con rutas absolutas. La rotación conserva los últimos N.
