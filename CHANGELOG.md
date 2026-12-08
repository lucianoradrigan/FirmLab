# Changelog

*Español: [CHANGELOG.es.md](CHANGELOG.es.md).* Versions follow [semver](https://semver.org/);
`make release VERSION=x.y.z` builds a version's archives locally (it publishes nothing).

## 0.12.0 — unreleased

The platform installs on a student's laptop, and a course server is sized and measured.

- **Three install profiles**, one launcher (`embedded-ia`) for Windows, macOS and Linux (amd64 and
  arm64), started with a double-click: **Lite** (the guide served locally, no Docker, works
  offline), **Standard** (+ compiling and emulation) and **Full** (+ Dr. Siete on the laptop).
  `embedded-ia doctor` recommends one; `install`, `start`, `stop`, `status`, `update`,
  `uninstall`; `bundle` makes one offline file for computers without Internet.
- **Course server:** Settings → Course server sends compiling, emulation and Dr. Siete to the
  course's server while the guide stays on the laptop (`LAPTOP_CLIENTS=on` on the server).
- **Progress as a file:** Settings → Download my progress / Load progress from a file, to move to
  another computer or keep a copy. A progress file never changes the course server.
- **Server presets** small, medium and large (`DEPLOY_PRESET`), `make deploy-doctor`, and a load
  test (`tools/loadtest`) with the measured capacity in `docs/servidor.md`.
- **Dr. Siete's line:** first come first served, with the student's place shown while waiting;
  `ASSISTANT_SLOTS` answers at a time on a GPU server.
- The emulator's WebSocket refuses pages from other sites (`RUNNER_ALLOWED_ORIGINS` for extras).
- The API and runner ports listen on 127.0.0.1 only.
- Guides: `docs/install-students.md`, `docs/servidor.md`.

## Earlier

Stages 0–11 (board packs, theory, KiCad, compiling and emulation, Dr. Siete, deployment, Arduino
Uno, Raspberry Pi): see [PLAN.md](PLAN.md) §3 and §5.
