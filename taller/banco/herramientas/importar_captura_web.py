"""Importa las capturas hechas con la página entregas/kit-capturas-imv2/captura.html.

La página (Chrome o Edge, Web Serial) le habla al firmware de captura igual que capturar.py y guarda
todo lo que llegó en un .txt con un encabezado. Este script lo convierte en lo mismo que escribe
capturar.py: <base>/<sensor>/<escenario>/<sesion>/data.csv y meta.json, más el flujo crudo en
<base>/_flujos/<escenario>-<sesion>.txt. Después siguen ajustar.py y ajustar_reproduccion.py.

Uso (los archivos vienen de otra persona: python -I y sin ejecutar nada de lo que traen):

    python -I herramientas/importar_captura_web.py [--base crudo/im-v2] archivo.txt [archivo.txt ...]

Formato del archivo (captura-web formato 1), línea por línea:
    # captura-web formato=1 pagina=<versión>
    # escenario=<id> sesion=<sNN> chip=<chip-x> placa=<id>
    # fecha=<ISO 8601 con zona>          (hora del computador al recibir OK START)
    # sensores=<lista>
    # condiciones=<texto>   # autores=<texto>   # notas=<texto>
    # info …                              (la respuesta de INFO, tal cual)
    I,… / M,… / E,… / S,…                 (las líneas del firmware)
    # evento t_s=<s> etiqueta=<id> origen=programado|en-vivo
    OK STOP …
"""

import argparse
import datetime
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capturar  # noqa: E402
import perfil  # noqa: E402

ID = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")


class ArchivoInvalido(Exception):
    pass


def leer(ruta):
    """El archivo → (encabezado, infos, filas por sensor, estados, eventos, flujo, avisos)."""
    with open(ruta, encoding="utf-8", errors="replace") as fh:
        lineas = [capturar.MAC.sub("<mac>", l.rstrip("\r\n")) for l in fh]
    if not lineas or not lineas[0].startswith("# captura-web formato=1"):
        raise ArchivoInvalido("no es una captura de la página (falta '# captura-web formato=1')")
    enc, infos, flujo, eventos, otras = {}, [], [], [], []
    for l in lineas[1:]:
        if l.startswith("# info "):
            infos.append(l)
            flujo.append(l)
        elif l.startswith("# evento "):
            par = dict(p.split("=", 1) for p in l[9:].split() if "=" in p)
            try:
                eventos.append({"t_s": round(float(par["t_s"]), 3), "etiqueta": par.get("etiqueta", "evento"),
                                "origen": par.get("origen", "en-vivo")})
            except (KeyError, ValueError):
                otras.append(l)
        elif l.startswith("# "):
            # "# clave=valor" o varias "clave=valor" en la misma línea (escenario, sesión, chip, placa).
            texto = l[2:]
            m = re.match(r"(condiciones|autores|notas|descripcion)=(.*)", texto)
            if m:
                enc[m.group(1)] = m.group(2).strip()
            else:
                for p in texto.split():
                    if "=" in p:
                        k, v = p.split("=", 1)
                        enc[k] = v
        else:
            flujo.append(l)
    for clave in ("escenario", "sesion", "chip", "placa", "fecha", "sensores"):
        if not enc.get(clave):
            raise ArchivoInvalido(f"falta '{clave}' en el encabezado")
    if not ID.fullmatch(enc["escenario"]):
        raise ArchivoInvalido("el escenario va en minúsculas con guiones")
    if not re.fullmatch(r"s\d{2}", enc["sesion"]):
        raise ArchivoInvalido("la sesión va como s01, s02…")
    if not re.fullmatch(r"chip-[a-z]+", enc["chip"]):
        raise ArchivoInvalido("el chip va como chip-a, chip-b…")
    return enc, infos, flujo, eventos, otras


def importar(ruta, base=None):
    enc, infos, flujo, eventos, otras = leer(ruta)
    prf = perfil.cargar(enc["placa"])
    cfg = capturar.leer_info(infos)
    version = next((v for k, v in cfg.items() if k.startswith("version=")), {})
    if f"version={capturar.VERSION_FIRMWARE}" not in " ".join(infos):
        raise ArchivoInvalido(f"firmware inesperado: {infos[:1]}")
    if version.get("placa") != prf["id"]:
        raise ArchivoInvalido(f"el firmware se compiló para {version.get('placa')!r}, no para {prf['id']!r}")
    sensores = [s for s in enc["sensores"].split(",") if s]
    for s in sensores:
        if s not in capturar.SENSORES:
            raise ArchivoInvalido(f"sensor desconocido: {s}")
        if cfg.get(s, {}).get("on") != 1:
            raise ArchivoInvalido(f"{s} figura en sensores pero el firmware lo tenía apagado")
    filas = {s: [] for s in sensores}
    estados = []
    for l in flujo:
        if len(l) > 2 and l[1] == "," and l[0] in capturar.PREFIJO:
            s = capturar.PREFIJO[l[0]]
            if s in filas:
                try:
                    filas[s].append(capturar.convertir(s, l[2:].split(","), cfg.get(s, {})))
                except (ValueError, KeyError):
                    otras.append(l)   # una línea cortada (por ejemplo, la última si se desenchufó)
        elif l.startswith("S,"):
            try:
                estados.append([int(x) for x in l[2:].split(",")])
            except ValueError:
                otras.append(l)
    base = base or os.path.join("crudo", prf["id"])
    os.makedirs(os.path.join(base, "_flujos"), exist_ok=True)
    with open(os.path.join(base, "_flujos", f"{enc['escenario']}-{enc['sesion']}.txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(flujo) + "\n")
    fecha = datetime.datetime.fromisoformat(enc["fecha"])
    ultimo = capturar.escribir(
        base, prf["id"], sensores, cfg, filas, estados, eventos, fecha,
        escenario=enc["escenario"], sesion=enc["sesion"], chip=enc["chip"],
        i2c_hz=int(cfg.get("version=" + capturar.VERSION_FIRMWARE, {}).get("i2c_hz") or prf["i2c"]["hz"]),
        condiciones=enc.get("condiciones", ""), autores=enc.get("autores") or "pendiente",
        descripcion=enc.get("descripcion", ""),
        origen={"herramienta": "captura-web", "pagina": enc.get("pagina", "?"), "archivo": os.path.basename(ruta),
                "notas": enc.get("notas", ""),
                "eventos_tiempo": "t_s de los eventos: reloj del computador desde que llegó OK START "
                                  "(unos ms después del START de la placa)"})
    print(f"estado final: fifo_max={ultimo[1]} B, desbordes={ultimo[2]}, errores_i2c={ultimo[3]}; "
          f"eventos={len(eventos)}")
    for l in otras:
        if not l.startswith(("OK", "# ")):
            print("aviso:", l[:120])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("archivos", nargs="+")
    ap.add_argument("--base", help="por omisión, crudo/<placa>")
    args = ap.parse_args()
    malos = 0
    for a in args.archivos:
        print(f"== {os.path.basename(a)}")
        try:
            importar(a, args.base)
        except (ArchivoInvalido, perfil.PerfilInvalido, ValueError) as e:
            print(f"  no se importó: {e}")
            malos += 1
    sys.exit(1 if malos else 0)


if __name__ == "__main__":
    main()
