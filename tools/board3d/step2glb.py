"""STEP assemblies → GLB, with OpenCascade's XCAF (names, colours and the assembly tree kept).

Runs in a throwaway container with OCP (the CAD originals never enter the repository):

    tools/board3d/cad.sh inspect <file.step> <out.json>     # tree: path, name, colour, bbox (mm)
    tools/board3d/cad.sh convert <file.step> <out.glb> [linear_mm] [angular_rad]

`inspect` lists every leaf instance with a unique path id (instance labels, not names: CAD names
repeat), its colour and its bounding box in the file's own frame (mm, Z up). `convert` tessellates
every solid (linear deflection in mm, angular in radians) and writes a binary glTF in metres, Y up
(glTF's axes; the CAD's Z becomes Y), one node per assembly instance with its CAD name, colours
from the STEP. tools/board3d/pi5_cad.py then moves it into the board frame and adds the anchors.
"""
from __future__ import annotations

import json
import sys
import time

from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.Bnd import Bnd_Box
from OCP.IFSelect import IFSelect_RetDone
from OCP.Message import Message_ProgressRange
from OCP.Quantity import Quantity_Color, Quantity_TOC_RGB
from OCP.RWGltf import RWGltf_CafWriter, RWGltf_WriterTrsfFormat
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_AsciiString, TCollection_ExtendedString
from OCP.TColStd import TColStd_IndexedDataMapOfStringString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopLoc import TopLoc_Location
from OCP.XCAFDoc import XCAFDoc_ColorTool, XCAFDoc_ColorType, XCAFDoc_DocumentTool


def read(path: str) -> TDocStd_Document:
    doc = TDocStd_Document(TCollection_ExtendedString("XmlXCAF"))
    reader = STEPCAFControl_Reader()
    reader.SetColorMode(True)
    reader.SetNameMode(True)
    reader.SetLayerMode(True)
    reader.SetPropsMode(True)
    started = time.time()
    if reader.ReadFile(path) != IFSelect_RetDone:
        raise SystemExit(f"cannot read {path}")
    if not reader.Transfer(doc):
        raise SystemExit(f"cannot transfer {path}")
    print(f"read {path} in {time.time() - started:.0f} s", file=sys.stderr)
    return doc


def name_of(label: TDF_Label) -> str:
    attr = TDataStd_Name()
    if label.FindAttribute(TDataStd_Name.GetID_s(), attr):
        return attr.Get().ToExtString()
    return ""


def colour_of(label: TDF_Label) -> str | None:
    c = Quantity_Color()
    for kind in (XCAFDoc_ColorType.XCAFDoc_ColorSurf, XCAFDoc_ColorType.XCAFDoc_ColorGen):
        if XCAFDoc_ColorTool.GetColor_s(label, kind, c):
            r, g, b = c.Red(), c.Green(), c.Blue()
            return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))
    return None


def inspect(path: str, out: str, doc: TDocStd_Document | None = None) -> None:
    doc = doc or read(path)
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    leaves: list[dict] = []

    def walk(label: TDF_Label, loc: TopLoc_Location, trail: list[str], inherited: str | None) -> None:
        ref = TDF_Label()
        target = label
        if shapes.IsReference_s(label) and shapes.GetReferredShape_s(label, ref):
            target = ref
        here = loc.Multiplied(shapes.GetLocation_s(label)) if shapes.IsReference_s(label) else loc
        tag = f"{name_of(label) or name_of(target)}#{label.Tag()}"
        colour = colour_of(label) or colour_of(target) or inherited
        if shapes.IsAssembly_s(target):
            kids = TDF_LabelSequence()
            shapes.GetComponents_s(target, kids, False)
            for i in range(1, kids.Length() + 1):
                walk(kids.Value(i), here, trail + [tag], colour)
            return
        shape = shapes.GetShape_s(target).Moved(here)
        box = Bnd_Box()
        BRepBndLib.Add_s(shape, box, False)
        if box.IsVoid():
            return
        x0, y0, z0, x1, y1, z1 = box.Get()
        leaves.append({
            "id": "/".join(trail + [tag]),
            "name": name_of(label) or name_of(target),
            "part": name_of(target),
            "colour": colour,
            "bbox": [round(v, 3) for v in (x0, y0, z0, x1, y1, z1)],
        })

    roots = TDF_LabelSequence()
    shapes.GetFreeShapes(roots)
    for i in range(1, roots.Length() + 1):
        walk(roots.Value(i), TopLoc_Location(), [], None)
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"source": path, "leaves": leaves}, f, indent=1)
    print(f"{len(leaves)} leaf instances → {out}", file=sys.stderr)


def convert(path: str, out: str, linear: float, angular: float, doc: TDocStd_Document | None = None) -> None:
    doc = doc or read(path)
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    roots = TDF_LabelSequence()
    shapes.GetFreeShapes(roots)
    started = time.time()
    for i in range(1, roots.Length() + 1):
        mesh = BRepMesh_IncrementalMesh(shapes.GetShape_s(roots.Value(i)), linear, False, angular, True)
        mesh.Perform()
    print(f"meshed (linear {linear} mm, angular {angular} rad) in {time.time() - started:.0f} s", file=sys.stderr)
    writer = RWGltf_CafWriter(TCollection_AsciiString(out), True)
    # The writer's default conversion: the document's mm, Z up → glTF's metres, Y up. The board
    # step (pi5_cad.py) scales it back to mm.
    writer.SetTransformationFormat(RWGltf_WriterTrsfFormat.RWGltf_WriterTrsfFormat_TRS)
    writer.SetMergeFaces(True)
    writer.SetSplitIndices16(False)
    meta = TColStd_IndexedDataMapOfStringString()
    if not writer.Perform(doc, meta, Message_ProgressRange()):
        raise SystemExit(f"cannot write {out}")
    print(f"wrote {out}", file=sys.stderr)


if __name__ == "__main__":
    cmd, *args = sys.argv[1:]
    if cmd == "inspect":
        inspect(args[0], args[1])
    elif cmd == "convert":
        convert(args[0], args[1], float(args[2]) if len(args) > 2 else 0.1, float(args[3]) if len(args) > 3 else 0.35)
    elif cmd == "both":  # one read of a large STEP: the tree, then the GLB
        document = read(args[0])
        inspect(args[0], args[1], document)
        convert(args[0], args[2], float(args[3]) if len(args) > 3 else 0.1, float(args[4]) if len(args) > 4 else 0.35, document)
    else:
        raise SystemExit(__doc__)
