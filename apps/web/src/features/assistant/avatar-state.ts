// Which pose PhD Radrigan shows (Etapa 13.10): pure, so the rules are tested without a browser.
// Lasting states follow the chat; the three one-shot states ("moments") play once and fall back
// on their own when their time is up.

export const AVATAR_STATES = [
  "idle",
  "listening",
  "thinking",
  "talking",
  "happy",
  "concerned",
  "waving",
  "offline",
] as const;
export type AvatarState = (typeof AVATAR_STATES)[number];

export type AvatarMomentKind = "happy" | "concerned" | "waving";

/** A one-shot state and when it started (ms, the same clock as `now`). */
export interface AvatarMoment {
  readonly kind: AvatarMomentKind;
  readonly at: number;
}

/** How long each one-shot state plays before going back (the CSS animations last as long). */
export const MOMENT_MS: Readonly<Record<AvatarMomentKind, number>> = {
  happy: 1800,
  concerned: 2600,
  waving: 2200,
};

export interface AvatarInputs {
  /** The tutor service answers. */
  readonly online: boolean;
  /** The student is typing a question (focus in the box with text, or a key in the last moments). */
  readonly typing: boolean;
  /** A question is out and no answer text has come yet. */
  readonly waiting: boolean;
  /** Answer text is arriving. */
  readonly streaming: boolean;
  readonly moment: AvatarMoment | null;
  readonly now: number;
}

/** Whether a moment is still playing at `now`. */
export const momentPlaying = (moment: AvatarMoment | null, now: number): moment is AvatarMoment =>
  moment !== null && now >= moment.at && now - moment.at < MOMENT_MS[moment.kind];

/** When the moment ends, to schedule the return to the lasting state. */
export const momentEnd = (moment: AvatarMoment): number => moment.at + MOMENT_MS[moment.kind];

/**
 * The pose to show. Offline wins (he is dimmed and still); then the chat's own work (answering,
 * waiting); then a moment that is still playing; then listening while the student types.
 */
export function avatarState({ online, typing, waiting, streaming, moment, now }: AvatarInputs): AvatarState {
  if (!online) return "offline";
  if (streaming) return "talking";
  if (waiting) return "thinking";
  if (momentPlaying(moment, now)) return moment.kind;
  if (typing) return "listening";
  return "idle";
}

/** A day stamp in the student's own time zone ("2026-12-08"), for the first wave of the day. */
export const dayStamp = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** He waves the first time the student sees him each day. */
export const firstSightToday = (lastSeenDay: string | null, today: string): boolean => lastSeenDay !== today;

/**
 * The moment a build gives him: a build that fails worries him, one that compiles and starts
 * pleases him. Only the step out of "building" counts, so re-renders never replay it.
 */
export function momentOfBuild(before: string, after: string): AvatarMomentKind | null {
  if (before !== "building" || after === before) return null;
  if (after === "build-failed") return "concerned";
  if (after === "starting" || after === "running") return "happy";
  return null;
}

/**
 * The floating button's pose: dimmed without the tutor service; a wave while the pointer is on
 * it or the keyboard focuses it; otherwise at rest.
 */
export function launcherState({ online, greeting }: { readonly online: boolean; readonly greeting: boolean }): AvatarState {
  if (!online) return "offline";
  return greeting ? "waving" : "idle";
}
