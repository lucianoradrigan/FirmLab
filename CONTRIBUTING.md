# Contribuir a FirmLab

Gracias por ayudar. Esta guía sirve para todo, desde corregir una palabra hasta agregar una placa.
Antes de un cambio grande, lee [`docs/arquitectura.md`](docs/arquitectura.md): es corta y nombra los
contratos en los que se apoya el código.

## Preparar el entorno

- Docker y `make`. Las pruebas corren **dentro de Docker**, con las imágenes fijadas del proyecto:
  así dan lo mismo en cualquier equipo.
- `make web` levanta la guía en http://localhost:5180; `make help` lista el resto.

## Reglas de todo cambio

Las que una herramienta puede revisar las revisa `make check`; el resto, quien revisa el PR.

- **Lógica pura en `.ts`**, componentes chicos, una responsabilidad por archivo. `domain/` y la lógica
  de los simuladores no importan React ni la instancia de i18n.
- **TypeScript estricto:** sin `any`, sin `!` sin comprobar y sin desactivar reglas del React
  Compiler. Sin `useMemo` ni `useCallback` escritos a mano: los pone el compilador.
- **Sin texto visible en el código.** Los textos de la interfaz van por i18next
  (`apps/web/src/locales/<idioma>/<espacio>.json` y `t()`); el contenido de las lecciones, por sus
  archivos de traducción. Ver [`apps/web/docs/I18N.md`](apps/web/docs/I18N.md).
- **CSS seguro para RTL:** solo propiedades lógicas (`margin-inline-start`, `inset-inline-end`,
  `text-align: start`).
- **Solo tokens de diseño:** colores, fuentes y radios salen de `apps/web/src/styles/tokens.css`,
  nunca valores sueltos.
- **Accesible:** botones y enlaces de verdad, etiquetas en los botones con ícono, ningún estado
  mostrado solo con color, y `prefers-reduced-motion` respetado.
- **Los teléfonos cuentan:** sin scroll horizontal de la página a 390 px. Lo ancho se desplaza
  dentro de sí mismo.
- **Pruebas mínimas para la lógica nueva** (Vitest, junto al módulo: `cosa.ts` → `cosa.test.ts`).
- **Dependencias fijadas exactamente** con pnpm (`pnpm add -E`).
- **Los datos son datos:** placas, piezas, bloques y lecciones nuevas van como packs en `packs/`,
  validados por `packages/pack-schema`. Agregar una placa no debería tocar el código del núcleo
  ([`docs/agregar-una-placa.md`](docs/agregar-una-placa.md)).
- **Licencias:** el código y el contenido propio son MIT. Lo que venga de terceros conserva su
  licencia y se anota en [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md); lo que no se puede
  redistribuir no entra. `upstream/` es una copia fijada de ESP32 Labs: no se edita.
- **Nada privado:** ni claves, ni correos personales, ni rutas de tu equipo, ni datos de hardware que
  identifiquen un equipo (MAC, número de serie, SSID, IP). `tools/check-public.sh` lo revisa.

## Antes de abrir un pull request

```sh
make check     # tipos, lint, pruebas de todos los paquetes y controles del repo
make build     # el bundle de producción
```

Si tocaste la API o el runner, también `make api-test` y `make runner-test`. Después abre en el
navegador lo que cambiaste, a 1280 y a 390 px, en tema claro y oscuro: sin errores en la consola y
sin scroll horizontal.

## Commits y pull requests

- Un tema por pull request.
- Para un cambio visible, una captura en el PR (escritorio y teléfono si cambió el diseño).
- Los cambios visibles para quien usa FirmLab van en los dos CHANGELOG (`CHANGELOG.md` y
  `CHANGELOG.es.md`).

## Licencia

Al contribuir, aceptas que tu aporte se publique bajo la [licencia MIT](LICENSE) del proyecto.
