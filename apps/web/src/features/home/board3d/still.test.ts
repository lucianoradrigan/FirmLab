import * as T from "three";
import { describe, expect, it } from "vitest";
import { projectNdc, readStillPoints, stillPoints, toCanvas, toPicture } from "./still";

// Etapa 21.6: the still picture's points, projected with the camera that took the picture.

function camera(): T.PerspectiveCamera {
  const c = new T.PerspectiveCamera(35, 1.6, 0.1, 100);
  c.position.set(3, 4, 5);
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  return c;
}
const viewProjection = (c: T.PerspectiveCamera) => new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).elements;

describe("the still picture's points (Etapa 21.6)", () => {
  it("projects as three.js's Vector3.project does", () => {
    const c = camera();
    const m = viewProjection(c);
    for (const p of [
      [0, 0, 0],
      [0.5, 0.1, -0.3],
      [-1.2, 0.4, 0.8],
    ] as const) {
      const want = new T.Vector3(...p).project(c);
      const got = projectNdc(m, p);
      expect(got?.x).toBeCloseTo(want.x, 9);
      expect(got?.y).toBeCloseTo(want.y, 9);
      expect(got?.z).toBeCloseTo(want.z, 9);
    }
    // The origin is where the camera looks: the middle of the view.
    expect(projectNdc(m, [0, 0, 0])?.x).toBeCloseTo(0, 9);
  });

  it("drops a point behind the camera", () => {
    const c = camera();
    expect(projectNdc(viewProjection(c), [6, 8, 10])).toBeNull();
  });

  it("goes to the canvas as Stage3d places its labels, then through renders.py's crop", () => {
    expect(toCanvas({ x: -1, y: 1, z: 0 }, { w: 800, h: 500 })).toEqual({ x: 0, y: 0 });
    expect(toCanvas({ x: 0, y: 0, z: 0 }, { w: 800, h: 500 })).toEqual({ x: 400, y: 250 });
    expect(toCanvas({ x: 1, y: -1, z: 0 }, { w: 800, h: 500 })).toEqual({ x: 800, y: 500 });
    // A 2× screenshot cropped to 1200 × 800 from (200, 100): the canvas's (400, 250) is at (1/2, 1/2).
    expect(toPicture({ x: 400, y: 250 }, { scale: 2, x: 200, y: 100, w: 1200, h: 800 })).toEqual({ x: 0.5, y: 0.5 });
  });

  it("writes the points of a board, rounded, without the ones off the picture", () => {
    const c = camera();
    const file = stillPoints(
      "im-v2",
      viewProjection(c),
      { mcu: [0, 0, 0], away: [40, 0, 0], behind: [6, 8, 10] },
      { w: 800, h: 500 },
      { scale: 2, x: 0, y: 0, w: 1600, h: 1000 },
    );
    expect(file).toEqual({ formato: 1, board: "im-v2", points: { mcu: { x: 0.5, y: 0.5 } } });
  });

  it("reads a points file, and refuses one that is not", () => {
    const good = { formato: 1, board: "im-v2", points: { mcu: { x: 0.25, y: 0.75 } } };
    expect(readStillPoints(good)).toEqual(good);
    expect(readStillPoints({ ...good, formato: 2 })).toBeNull();
    expect(readStillPoints({ ...good, points: { mcu: { x: 1.5, y: 0.5 } } })).toBeNull();
    expect(readStillPoints({ ...good, points: { mcu: { x: "0.5", y: 0.5 } } })).toBeNull();
    expect(readStillPoints(null)).toBeNull();
  });
});
