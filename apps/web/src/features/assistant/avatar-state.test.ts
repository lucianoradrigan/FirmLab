import { afterEach, describe, expect, it, vi } from "vitest";
import { avatarMoments } from "./avatar-moments";
import {
  type AvatarInputs,
  avatarState,
  dayStamp,
  firstSightToday,
  launcherState,
  MOMENT_MS,
  momentEnd,
  momentOfBuild,
  momentPlaying,
} from "./avatar-state";

const base: AvatarInputs = { online: true, typing: false, waiting: false, streaming: false, moment: null, now: 0 };

describe("PhD Radrigan's pose (Etapa 13.10)", () => {
  it("rests when nothing happens, listens while the student types", () => {
    expect(avatarState(base)).toBe("idle");
    expect(avatarState({ ...base, typing: true })).toBe("listening");
  });

  it("thinks while waiting and talks while the answer streams", () => {
    expect(avatarState({ ...base, waiting: true, typing: true })).toBe("thinking");
    expect(avatarState({ ...base, streaming: true })).toBe("talking");
  });

  it("is dimmed and still without the tutor service, whatever else happens", () => {
    expect(avatarState({ ...base, online: false, streaming: true, moment: { kind: "happy", at: 0 } })).toBe("offline");
  });

  it("plays a one-shot state over idle and listening, then goes back on its own", () => {
    const moment = { kind: "happy", at: 1000 } as const;
    expect(avatarState({ ...base, typing: true, moment, now: 1500 })).toBe("happy");
    expect(avatarState({ ...base, typing: true, moment, now: momentEnd(moment) })).toBe("listening");
    expect(avatarState({ ...base, moment, now: momentEnd(moment) + 1 })).toBe("idle");
  });

  it("lets the chat's own work win over a moment", () => {
    const moment = { kind: "waving", at: 0 } as const;
    expect(avatarState({ ...base, waiting: true, moment, now: 10 })).toBe("thinking");
  });

  it("knows when a moment plays", () => {
    const moment = { kind: "concerned", at: 100 } as const;
    expect(momentPlaying(moment, 99)).toBe(false);
    expect(momentPlaying(moment, 100)).toBe(true);
    expect(momentPlaying(moment, 100 + MOMENT_MS.concerned)).toBe(false);
    expect(momentPlaying(null, 100)).toBe(false);
  });

  it("waves at the first sight of each day", () => {
    const today = dayStamp(new Date(2026, 11, 8, 9, 30));
    expect(today).toBe("2026-12-08");
    expect(firstSightToday(null, today)).toBe(true);
    expect(firstSightToday("2026-12-07", today)).toBe(true);
    expect(firstSightToday(today, today)).toBe(false);
  });
});

describe("the floating button", () => {
  it("waves while pointed at or focused, rests otherwise, and is dimmed without the service", () => {
    expect(launcherState({ online: true, greeting: true })).toBe("waving");
    expect(launcherState({ online: true, greeting: false })).toBe("idle");
    expect(launcherState({ online: false, greeting: true })).toBe("offline");
  });
});

describe("a build's moment", () => {
  it("worries when the build fails and is pleased when it runs, only on leaving building", () => {
    expect(momentOfBuild("building", "build-failed")).toBe("concerned");
    expect(momentOfBuild("building", "starting")).toBe("happy");
    expect(momentOfBuild("building", "running")).toBe("happy");
    expect(momentOfBuild("running", "running")).toBeNull();
    expect(momentOfBuild("idle", "building")).toBeNull();
    expect(momentOfBuild("starting", "running")).toBeNull();
  });
});

describe("the moments store", () => {
  afterEach(() => vi.useRealTimers());

  it("holds a moment for its length and then clears it, telling its listeners", () => {
    vi.useFakeTimers();
    const heard = vi.fn();
    const stop = avatarMoments.subscribe(heard);
    avatarMoments.play("waving");
    expect(avatarMoments.current()?.kind).toBe("waving");
    vi.advanceTimersByTime(MOMENT_MS.waving - 1);
    expect(avatarMoments.current()?.kind).toBe("waving");
    vi.advanceTimersByTime(1);
    expect(avatarMoments.current()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });

  it("restarts the clock when a new moment comes in", () => {
    vi.useFakeTimers();
    avatarMoments.play("happy");
    vi.advanceTimersByTime(MOMENT_MS.happy - 100);
    avatarMoments.play("concerned");
    vi.advanceTimersByTime(200);
    expect(avatarMoments.current()?.kind).toBe("concerned");
    vi.advanceTimersByTime(MOMENT_MS.concerned);
    expect(avatarMoments.current()).toBeNull();
  });
});
