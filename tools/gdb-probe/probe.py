"""Línea P, P7.3: GDB contra QEMU, orden por orden y con su tiempo real, en el lab ESPA-01.

Lo llama run.sh, dentro del contenedor del emulador y sin red. Habla con GDB por su interfaz de máquina (MI),
como lo haría el puente del emulador. El resultado y la decisión: docs/emulacion.md, «Paso a paso con GDB».
"""
import os
import re
import select
import shutil
import subprocess
import time

B="/job/.pio/build/devkitc1"; shutil.copy(B+"/firmware.factory.bin","/tmp/f.bin"); os.truncate("/tmp/f.bin",16<<20)
ic=os.environ.get("ICOUNT","").split()
q=subprocess.Popen(["qemu-system-xtensa","-nographic","-machine","esp32s3",*ic,"-drive","file=/tmp/f.bin,if=mtd,format=raw","-serial","file:/tmp/uart.txt","-monitor","none","-gdb","tcp:127.0.0.1:1234","-S"],stderr=subprocess.DEVNULL)
time.sleep(1)
g=subprocess.Popen(["/gdb/bin/xtensa-esp32s3-elf-gdb","-nx","-q","--interpreter=mi3",B+"/firmware.elf"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,bufsize=1)
def rss(p):
    try: return int(re.search(r"VmHWM:\s+(\d+)",open(f"/proc/{p}/status").read())[1])//1024
    except Exception: return -1
def until(pat, secs):
    out=[]; end=time.time()+secs
    while time.time()<end:
        if not select.select([g.stdout],[],[],0.2)[0]: continue
        l=g.stdout.readline(); out.append(l.strip())
        if re.match(pat,l): return out
    return out+["(se agoto el tiempo)"]
def do(label, cmd, stop=False, secs=20):
    a=time.time(); g.stdin.write(cmd+"\n"); g.stdin.flush()
    o=until(r"\^(error)|\*stopped" if stop else r"\^(done|error|connected)", secs)
    l=o[-1]; m=re.search(r'reason="([^"]+)".*?func="([^"]*)".*?(?:line="(\d+)")?',l); ln=re.search(r'line="(\d+)"',l); f=re.search(r'file="([^"]*)"',l)
    print(f"{label:<18}{(time.time()-a)*1000:8.0f} ms  ", (f"{m[1]} en {m[2]} {os.path.basename(f[1]) if f else ''}:{ln[1] if ln else '?'}" if m else l[:170]), flush=True)
    return o
until(r"\(gdb\)",10)
do("conecta","-target-select remote 127.0.0.1:1234",False)
do("punto en loop","-break-insert -t -h loop")
do("hasta loop","-exec-continue",True)
for i in range(8): do(f"siguiente {i}","-exec-next",True)
do("pila","-stack-list-frames 0 3")
do("punto main:37","-break-insert -t -h main.cpp:37")
do("hasta main:37","-exec-continue",True)
do("entrar","-exec-step",True)
do("variables","-stack-list-variables --simple-values")
do("millis()","-data-evaluate-expression millis()")
do("GPIO OUT","-data-evaluate-expression *(unsigned*)0x60004004")
print("memoria maxima: gdb",rss(g.pid),"MB; qemu",rss(q.pid),"MB")
g.kill(); q.kill(); print("uart:",open("/tmp/uart.txt",errors="replace").read()[-120:].split("\n"))
