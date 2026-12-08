import type { CSSProperties } from "react";
import type { TutorialGroup } from "@/content/pcb-tutorials";
import type { IconName } from "@/ui/Icon";

// Each PCB topic's icon and colour (Etapa 15.2). The colour comes from the topic's tokens
// (styles/tokens.css --topic-<group>, -ink, -soft): a component sets them as --topic, --topic-ink
// and --topic-soft on its box and its CSS reads only those three. Never colour alone: the icon and
// the topic's name go with it.

export const TOPIC_ICON: Readonly<Record<TutorialGroup, IconName>> = {
  basics: "topic-basics",
  libraries: "topic-libraries",
  power: "volt",
  signal: "frequency",
  verification: "topic-verification",
  projects: "board",
};

/** The custom properties that colour a box in its topic's colours. */
export const topicStyle = (group: TutorialGroup): CSSProperties =>
  ({
    "--topic": `var(--topic-${group})`,
    "--topic-ink": `var(--topic-${group}-ink)`,
    "--topic-soft": `var(--topic-${group}-soft)`,
  }) as CSSProperties;
