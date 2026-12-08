import * as T from "three";
import { describe, expect, it } from "vitest";
import type { Board } from "@/domain/board";
import { BOARDS } from "@/platform/board-registry";
import { OCCLUDER_LAYER } from "@/ui/stage3d/stage3d";
import { anchorLights, markOccluders, modelAnchors, placeModel, UNITS_PER_MM } from "./glb-scene";

const board = (id: string): Board => {
  const b = BOARDS.get(id);
  if (!b) throw new Error(`no board ${id}`);
  return b;
};

/** A model like tools/board3d writes: a PCB, a tall connector hanging off one edge. */
function drawn(): T.Group {
  const model = new T.Group();
  const pcb = new T.Mesh(new T.BoxGeometry(85, 1.6, 56));
  pcb.position.y = -0.8;
  const usb = new T.Mesh(new T.BoxGeometry(17, 16, 13));
  usb.position.set(40, 8, 0);
  model.add(pcb, usb);
  return model;
}

/** Where a point given in mm on the model ends up in the scene. */
function scenePoint(holder: T.Object3D, mm: [number, number, number]): T.Vector3 {
  holder.updateMatrixWorld(true);
  return new T.Vector3(...mm).applyMatrix4(holder.matrixWorld);
}

describe("the course's model files", () => {
  it.each(["raspberry-pi-5", "raspberry-pi-zero-2w", "arduino-uno-r3"])(
    "%s keeps its board frame through the registry",
    (id) => {
      const model3d = board(id).model3d;
      expect("src" in model3d && model3d.frame).toBe("board");
    },
  );
});

describe("placeModel", () => {
  it("only scales a model in the board frame, so an anchor in mm lands on the same point", () => {
    const holder = new T.Group();
    placeModel(T, holder, drawn(), board("raspberry-pi-5"));
    // The USB connector's top centre, in mm, is the anchor's point divided by 10.
    const p = scenePoint(holder, [40, 16, 0]);
    expect(p.x).toBeCloseTo(40 * UNITS_PER_MM);
    expect(p.y).toBeCloseTo(16 * UNITS_PER_MM);
    expect(p.z).toBeCloseTo(0);
    // The PCB's top face stays at y = 0.
    expect(scenePoint(holder, [0, 0, 0]).y).toBeCloseTo(0);
  });

  it("fits a model of unknown frame to the board's size instead", () => {
    const holder = new T.Group();
    const pack = { ...board("raspberry-pi-5"), model3d: { src: "x.glb" } } satisfies Board;
    placeModel(T, holder, drawn(), pack);
    const size = new T.Box3().setFromObject(holder).getSize(new T.Vector3());
    // Its longest side (the PCB and the overhanging USB: 93.5 mm) becomes the board's 85 mm.
    expect(size.x).toBeCloseTo(8.5);
  });
});

describe("anchorLights", () => {
  it("maps each anchor to the meshes of the components its extras name", () => {
    const root = new T.Group();
    const usb = new T.Group();
    usb.name = "partusb-c"; // three.js strips ":" from names; the file's own name is in userData
    usb.userData = { name: "part:usb-c" };
    const body = new T.Mesh(new T.BoxGeometry(1, 1, 1));
    usb.add(body);
    const anchor = new T.Object3D();
    anchor.userData = { name: "anchor:pi5-power", lights: ["part:usb-c", "part:missing"] };
    const bare = new T.Object3D();
    bare.userData = { name: "anchor:pi5-fan" };
    root.add(usb, anchor, bare);
    const lights = anchorLights(root);
    expect(lights.get("pi5-power")).toEqual([body]);
    expect(lights.get("pi5-fan")).toEqual([]);
    expect([...lights.keys()].sort()).toEqual(["pi5-fan", "pi5-power"]);
  });
});

describe("markOccluders", () => {
  it("puts only named components (not the loose rest) on the occluder layer", () => {
    const named = (name: string) => {
      const g = new T.Group();
      g.userData = { name };
      const m = new T.Mesh(new T.BoxGeometry(1, 1, 1));
      g.add(m);
      return { g, m };
    };
    const usb = named("part:usb-c");
    const rest = named("part:board");
    const root = new T.Group();
    root.add(usb.g, rest.g);
    const probe = new T.Layers();
    probe.set(OCCLUDER_LAYER);
    expect(markOccluders(root)).toBe(true);
    expect(usb.m.layers.test(probe)).toBe(true);
    expect(rest.m.layers.test(probe)).toBe(false);
    expect(markOccluders(new T.Group())).toBe(false);
  });
});

describe("modelAnchors", () => {
  it("reads each anchor node's world position", () => {
    const root = new T.Group();
    root.scale.setScalar(UNITS_PER_MM);
    const a = new T.Object3D();
    a.userData = { name: "anchor:pi5-fan" };
    a.position.set(24.7, 4.33, -24);
    root.add(a);
    root.updateMatrixWorld(true);
    const at = modelAnchors(T, root).get("pi5-fan");
    expect(at?.x).toBeCloseTo(2.47);
    expect(at?.z).toBeCloseTo(-2.4);
  });
});
