"""pytest de los bloques Python (Etapa 16.2): cada bloque es una carpeta con su módulo; los
que usan otro bloque (el códec) lo encuentran porque esta raíz agrega esas carpetas al path."""
import sys
from pathlib import Path

ROOT = Path(__file__).parent
for block in sorted(ROOT.iterdir()):
    if (block / "block.json").is_file() and any(block.glob("*.py")):
        sys.path.insert(0, str(block))
