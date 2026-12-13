# Avisos de los `.wasm` de referencia (Etapa 17.5)

Estos binarios (`make wasm-drivers`, `tools/wasm/build-drivers.sh`) son los labs de sensores de la
ESP32 compilados a WebAssembly con **wasi-sdk 34.0**. Cada uno contiene:

- el bloque de `packs/blocks/<bloque>` y su ejemplo (FirmLab; los adaptados de Nebula Edge, con
  autorización de su autor, Gabriel Díaz Carrasco: ver `THIRD_PARTY_NOTICES.md` §5);
- `bmi270.wasm`, además, el arreglo `bmi270_config_file[]` de Bosch Sensortec (BSD‑3‑Clause, aviso
  completo en `THIRD_PARTY_NOTICES.md` §5 y en la cabecera del archivo);
- la capa de compatibilidad `tools/wasm/compat` (FirmLab, MIT);
- partes de **wasi-libc** (commit `2e6fb9d8ee0cdf9e431fbcabe8af3115de000a13`) y de compiler-rt.

compiler-rt es Apache‑2.0 WITH LLVM‑exception: la excepción no exige aviso por el código que queda
dentro de un binario. wasi-libc se distribuye a elección bajo Apache‑2.0 WITH LLVM‑exception,
Apache‑2.0 o MIT; FirmLab usa la MIT. Sus partes de terceros llevan estos avisos:

## musl (libc-top-half/musl) — MIT

```
Copyright © 2005-2020 Rich Felker, et al.

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## cloudlibc (libc-bottom-half/cloudlibc) — BSD‑2‑Clause

```
Copyright (c) 2015-2017 Nuxi (https://nuxi.nl/) and contributors.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR AND CONTRIBUTORS ``AS IS'' AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE AUTHOR OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
SUCH DAMAGE.
```

## dlmalloc — CC0 (dominio público)

Escrito por Doug Lea y liberado al dominio público (Creative Commons CC0).
