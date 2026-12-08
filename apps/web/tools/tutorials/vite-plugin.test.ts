import { describe, expect, it } from "vitest";
import { byteRange } from "./vite-plugin";

describe("tutorial video ranges", () => {
  it("answers the ranges a video element asks for, within the file", () => {
    expect(byteRange("bytes=0-", 1000)).toEqual([0, 999]);
    expect(byteRange("bytes=100-199", 1000)).toEqual([100, 199]);
    expect(byteRange("bytes=900-5000", 1000)).toEqual([900, 999]);
    expect(byteRange("bytes=-100", 1000)).toEqual([900, 999]);
    expect(byteRange("bytes=2000-", 1000)).toBeNull();
    expect(byteRange(undefined, 1000)).toBeNull();
    expect(byteRange("items=0-1", 1000)).toBeNull();
  });
});
