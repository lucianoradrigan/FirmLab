// The 3D box's message: WebGL is blamed only when WebGL is what is missing; a file that did not
// arrive (the server is off, the page came from the browser's copy) says so and can be asked again.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { expect, it, vi } from "vitest";
import { StageBox } from "./StageBox";
import type { StageStatus } from "./use-stage";

const show = (status: StageStatus, onRetry?: () => void) =>
  render(
    <StageBox
      boxRef={createRef<HTMLDivElement>()}
      canvasRef={createRef<HTMLCanvasElement>()}
      labelsRef={createRef<HTMLDivElement>()}
      stageRef={{ current: null }}
      status={status}
      label="The board"
      fallback="The cards still work."
      {...(onRetry ? { onRetry } : {})}
    />,
  );

it("without WebGL, says so and offers no retry", () => {
  show("failed", () => {});
  expect(screen.getByRole("status").textContent).toMatch(/WebGL.*The cards still work\./);
  expect(screen.queryByRole("button")).toBeNull();
});

it("when the model did not arrive, does not blame WebGL and tries again", async () => {
  const onRetry = vi.fn();
  show("unloaded", onRetry);
  const message = screen.getByRole("status").textContent;
  expect(message).toMatch(/FirmLab.*The cards still work\./);
  expect(message).not.toMatch(/WebGL/);
  await userEvent.click(screen.getByRole("button"));
  expect(onRetry).toHaveBeenCalledOnce();
});

it("offers no retry where nobody can build the view again", () => {
  show("unloaded");
  expect(screen.queryByRole("button")).toBeNull();
});
