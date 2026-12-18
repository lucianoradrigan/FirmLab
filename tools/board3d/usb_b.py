"""Etapa 25.2: a USB-B receptacle (through hole, right angle) drawn by this project (MIT), because
KiCad's official 3D library has no USB-B model.

    python3 -I usb_b.py out.step      # in firmlab-local/cad:dev (OpenCascade, as step2glb.py)

Generic shape from the USB 2.0 type B receptacle: 12.0 × 16.0 mm on the board, 10.9 mm tall, the
opening on the −y side of the model (KiCad model frame: x right, y up the board, z up). Two solids:
"shell" (the metal can, with the plug opening cut in) and "tongue" (the plastic tongue inside).
The model is centred on its footprint's drawing (uno_kicad.py places it there).
"""
from __future__ import annotations

import sys

from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeFace
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakePrism
from OCP.gp import gp_Pnt, gp_Vec
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorType
from OCP.Quantity import Quantity_Color, Quantity_TOC_RGB
from OCP.STEPControl import STEPControl_AsIs

W, L, H = 12.0, 16.0, 10.9  # width (x), length (y), height (z)
OPEN_W, OPEN_H, CHAMFER, DEPTH = 8.45, 7.78, 1.3, 11.0  # the type-B plug's profile


def box(x0: float, y0: float, z0: float, dx: float, dy: float, dz: float):
    return BRepPrimAPI_MakeBox(gp_Pnt(x0, y0, z0), dx, dy, dz).Shape()


def opening():
    """The type-B profile (a rectangle with its two top corners chamfered), pushed in along +y."""
    z0 = 1.6
    w, h, c = OPEN_W / 2, OPEN_H, CHAMFER
    pts = [(-w, z0), (w, z0), (w, z0 + h - c), (w - c, z0 + h), (-w + c, z0 + h), (-w, z0 + h - c)]
    poly = BRepBuilderAPI_MakePolygon()
    for x, z in pts:
        poly.Add(gp_Pnt(x, -L / 2 - 0.1, z))
    poly.Close()
    face = BRepBuilderAPI_MakeFace(poly.Wire()).Face()
    return BRepPrimAPI_MakePrism(face, gp_Vec(0, DEPTH + 0.1, 0)).Shape()


def main(out: str) -> None:
    shell = BRepAlgoAPI_Cut(box(-W / 2, -L / 2, 0, W, L, H), opening()).Shape()
    # The tongue: a plastic block hanging from the top of the opening, 2.6 mm shorter than it.
    tongue = box(-2.9, -L / 2 + 1.6, 1.6 + 3.4, 5.8, DEPTH - 1.6, 2.4)
    doc = TDocStd_Document(TCollection_ExtendedString("usb-b"))
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colors = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    for name, shape, rgb in (("shell", shell, (0.83, 0.85, 0.86)), ("tongue", tongue, (0.94, 0.94, 0.92))):
        label = shapes.AddShape(shape, False)
        TDataStd_Name.Set_s(label, TCollection_ExtendedString(name))
        colors.SetColor(label, Quantity_Color(*rgb, Quantity_TOC_RGB), XCAFDoc_ColorType.XCAFDoc_ColorSurf)
    writer = STEPCAFControl_Writer()
    writer.SetNameMode(True)
    writer.SetColorMode(True)
    writer.Transfer(doc, STEPControl_AsIs)
    if writer.Write(out) != IFSelect_RetDone:
        raise SystemExit(f"could not write {out}")
    print(f"wrote {out}")


if __name__ == "__main__":
    main(sys.argv[1])
