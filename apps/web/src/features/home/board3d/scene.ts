import type * as Three from "three";

// What the board explorer needs from any board's 3D model.
export interface BoardScene {
  /** Glow one part (the callout you are on), or none. Unknown ids light nothing. */
  highlight(part: string | null): void;
  /**
   * The board's own animation. The board registers it as the stage's frame callback; a scene that
   * registers its own afterwards calls it from there.
   */
  readonly frame: (t: number) => void;
  /** The board itself: what can hide a callout's point from the camera. */
  readonly root: Three.Object3D;
  /**
   * True once the model the callouts point at is on screen. Drawn models are ready at once; a model
   * file only after it loaded, so no point shows on a board that is not there yet.
   */
  ready(): boolean;
}
