"""Etapa 25.2: the UNO R3's STEP (exported by KiCad) → inspect.json and raw.glb, with every solid
named after its footprint's reference.

    python3 -I uno_step.py uno.step inspect.json raw.glb     # in firmlab-local/cad:dev

KiCad names each component instance of its STEP after the reference ("C10") and its shape after
the 3D model ("C_0603_1608Metric"); step_board.py finds a callout's components by "<name>:<REF>".
Each instance becomes "<model>:<REF>". The board's own layers
are named PCB, pads, mask-top, mask-bottom, silk-top and silk-bottom. Then step2glb.py's inspect and
convert run on the renamed document (0.05 mm and 0.3 rad: small parts keep their shape).
"""
from __future__ import annotations

import sys

sys.path.insert(0, "/tools")
from step2glb import convert, inspect, read  # noqa: E402

from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.XCAFDoc import XCAFDoc_DocumentTool


def name_of(label: TDF_Label) -> str:
    attr = TDataStd_Name()
    if label.FindAttribute(TDataStd_Name.GetID_s(), attr):
        return attr.Get().ToExtString()
    return ""


def main(step: str, inspect_out: str, glb_out: str, linear: str = "0.05", angular: str = "0.3") -> None:
    doc = read(step)
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    renamed: list[str] = []
    layers = {"_PCB": "PCB", "_pad": "pads", "_soldermask": "mask", "_silkscreen": "silk"}

    def rename(label: TDF_Label, top: bool) -> None:
        ref = TDF_Label()
        target = label
        if shapes.IsReference_s(label) and shapes.GetReferredShape_s(label, ref):
            target = ref
        name, part = name_of(label), name_of(target)
        if top:
            for suffix, base in layers.items():
                if part.endswith(suffix) or name.endswith(suffix):
                    box = Bnd_Box()
                    BRepBndLib.Add_s(shapes.GetShape_s(label), box, False)
                    new = base if base in ("PCB", "pads") else f"{base}-{'bottom' if box.Get()[2] < 0.5 else 'top'}"
                    break
            else:
                # A component instance: KiCad names it after the reference ("C10"); its shape
                # after the 3D model ("C_0603_1608Metric").
                new = f"{part}:{name}"
            TDataStd_Name.Set_s(label, TCollection_ExtendedString(new))
            renamed.append(new)
            return
        if shapes.IsAssembly_s(target):
            kids = TDF_LabelSequence()
            shapes.GetComponents_s(target, kids, False)
            for i in range(1, kids.Length() + 1):
                rename(kids.Value(i), True)

    roots = TDF_LabelSequence()
    shapes.GetFreeShapes(roots)
    for i in range(1, roots.Length() + 1):
        rename(roots.Value(i), False)
    print(f"renamed {len(renamed)} instances", file=sys.stderr)
    inspect(step, inspect_out, doc)
    convert(step, glb_out, float(linear), float(angular), doc)


if __name__ == "__main__":
    main(*sys.argv[1:])
