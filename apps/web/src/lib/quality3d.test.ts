import { describe, expect, it } from "vitest";
import { isProgressKey } from "@/platform/progress-file";
import { chooseLight, isLowEnd, isSoftwareRenderer, mayFallToStill, STILL_FOR_MS, STILL_FPS, stillView } from "./quality3d";

const GPU = { renderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)", memoryGb: 8, cores: 8 };

describe("3D quality (Etapa 19.5)", () => {
  it("recognises software renderers", () => {
    expect(isSoftwareRenderer("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)")).toBe(true);
    expect(isSoftwareRenderer("llvmpipe (LLVM 15.0.7, 256 bits)")).toBe(true);
    expect(isSoftwareRenderer("ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)")).toBe(true);
    expect(isSoftwareRenderer(GPU.renderer)).toBe(false);
    expect(isSoftwareRenderer("Apple GPU")).toBe(false);
    expect(isSoftwareRenderer(null)).toBe(false);
  });

  it("knows a low-resource device", () => {
    expect(isLowEnd({ renderer: null, memoryGb: 2 })).toBe(true);
    expect(isLowEnd({ renderer: null, cores: 2 })).toBe(true);
    expect(isLowEnd({ renderer: null, memoryGb: 4, cores: 4 })).toBe(false);
    expect(isLowEnd({ renderer: null })).toBe(false);
  });

  it("auto: high on a GPU, basic in software, on a weak device or after a slow session", () => {
    expect(chooseLight("auto", GPU, false)).toBe("high");
    expect(chooseLight("auto", { ...GPU, renderer: "SwiftShader" }, false)).toBe("basic");
    expect(chooseLight("auto", { ...GPU, cores: 2 }, false)).toBe("basic");
    expect(chooseLight("auto", GPU, true)).toBe("basic");
    expect(chooseLight("auto", { renderer: null }, false)).toBe("high");
  });

  it("high and basic are obeyed whatever the machine", () => {
    expect(chooseLight("high", { renderer: "llvmpipe", cores: 1 }, true)).toBe("high");
    expect(chooseLight("basic", GPU, false)).toBe("basic");
  });

  it("travels in the progress file", () => {
    expect(isProgressKey("firmlab-quality-3d")).toBe(true);
  });
});

describe("the still picture, «mínima» (Etapa 21.6)", () => {
  it("falls once, under 5 frames a second for 5 s, and only in automatic quality", () => {
    stillView.reset();
    expect([STILL_FPS, STILL_FOR_MS]).toEqual([5, 5000]);
    expect(mayFallToStill("auto")).toBe(true);
    expect(mayFallToStill("basic")).toBe(false);
    expect(mayFallToStill("high")).toBe(false);
    stillView.fall();
    expect(stillView.state()).toBe("still");
    expect(mayFallToStill("auto")).toBe(false);
  });

  it("goes back to 3D on the student's word, and stays there for the session", () => {
    stillView.reset();
    stillView.fall();
    stillView.back();
    expect(stillView.state()).toBe("chosen-3d");
    stillView.fall();
    expect(stillView.state()).toBe("chosen-3d");
    expect(mayFallToStill("auto")).toBe(false);
    stillView.reset();
  });

  it("is not saved: a reload starts in 3D", () => {
    stillView.reset();
    stillView.fall();
    expect(Object.keys(localStorage).filter((k) => k.includes("still"))).toEqual([]);
    stillView.reset();
  });
});
