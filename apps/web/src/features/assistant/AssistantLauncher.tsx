import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { assistantHealthQuery } from "@/domain/assistant/assistant-api";
import { assistantChat, useAssistantOpen, useAssistantOpened } from "./assistant-open";
import styles from "./assistant.module.css";
import { launcherState, MOMENT_MS } from "./avatar-state";
import { DrSieteAvatar } from "./DrSieteAvatar";

const AssistantPanel = lazy(() => import("./AssistantPanel"));

/**
 * PhD Radrigan's floating button, at the bottom inline-end corner of every screen. The panel it
 * opens answers when the local LLM is up (`make web-ai`); otherwise it says, in plain words, why
 * not and what to read instead. The panel stays mounted once opened, so closing it keeps the
 * conversation.
 */
export function AssistantLauncher() {
  const { t } = useTranslation();
  const health = useQuery(assistantHealthQuery);
  const open = useAssistantOpen();
  const opened = useAssistantOpened();
  // A short wave while the pointer is on the button or the keyboard focuses it.
  const [greeting, setGreeting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const greet = () => {
    if (timer.current) clearTimeout(timer.current);
    setGreeting(true);
    timer.current = setTimeout(() => setGreeting(false), MOMENT_MS.waving);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const online = health.isPending || health.data?.enabled === true;
  return (
    <>
      <button
        type="button"
        className={styles.fab}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("layout.assistantOpen")}
        hidden={open}
        onClick={assistantChat.toggle}
        onPointerEnter={greet}
        onFocus={greet}
      >
        <span className={styles.fabFace}>
          <DrSieteAvatar state={launcherState({ online, greeting })} size={76} />
        </span>
        <span className={styles.fabLabel}>{t("layout.assistant")}</span>
      </button>
      {opened ? (
        <Suspense fallback={null}>
          <AssistantPanel
            open={open}
            health={health.data ?? null}
            reachable={health.isPending ? null : !health.isError}
            onClose={assistantChat.close}
          />
        </Suspense>
      ) : null}
    </>
  );
}
