# Wheels for the Raspberry Pi in the browser (Etapa 14.3)

Served beside Pyodide (`/pyodide/<version>/wheels/`, see `tools/pyodide/vite-plugin.ts`) and
unpacked by the Pi worker without any network access beyond this site. Exact files from PyPI,
checked by `tools/pyodide/vite-plugin.ts` against these hashes at build time.

| File | Version | Licence | sha256 | Source |
|---|---|---|---|---|
| `gpiozero-2.0.1.post3-py3-none-any.whl` | 2.0.1.post3 | BSD-3-Clause | `d491734803a9bc6036602e6b8bbd73fb25c33da88de0fcd11a40e890b8bc2d3b` | https://pypi.org/project/gpiozero/2.0.1.post3/ |
| `colorzero-2.0-py2.py3-none-any.whl` | 2.0 (gpiozero's dependency) | BSD-3-Clause | `0e60d743a6b8071498a56465f7719c96a5e92928f858bab1be2a0d606c9aa0f8` | https://pypi.org/project/colorzero/2.0/ |

The mock pin factory used is gpiozero's own (`gpiozero.pins.mock.MockFactory`, documented under
"Mock pins" in https://gpiozero.readthedocs.io/en/stable/api_pins.html).
