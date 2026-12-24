import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import type { AssistantHealth, PlatformLink, Source } from "@/domain/assistant/assistant-api";
import { splitAnswer } from "@/domain/assistant/blocks";
import { segmentAnswer, shortTitle } from "@/domain/assistant/citations";
import { inlineMarks } from "@/domain/assistant/marks";
import { lessonOfRoute } from "@/domain/assistant/screen";
import { starterKeys } from "@/domain/assistant/starters";
import { useLocale } from "@/i18n/use-locale";
import { useActiveBoard } from "@/platform/board-store";
import { fixedSection, useChosenSection } from "@/platform/section";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { CopyCommand } from "@/ui/CopyCommand";
import { Icon } from "@/ui/Icon";
import styles from "./assistant.module.css";
import { avatarMoments, usePlayingMoment } from "./avatar-moments";
import { avatarState, dayStamp, firstSightToday } from "./avatar-state";
import { DrSieteAvatar, radriganBust } from "./DrSieteAvatar";
import { ExampleCode } from "./ExampleCode";
import { usePublishedScreen } from "./screen-context";
import { type Exchange, useAssistantChat } from "./use-assistant-chat";

const REASONS = [
  "llm_offline",
  "no_index",
  "embed_failed",
  "chat_failed",
  "timeout",
  "busy",
  "interrupted",
  "failed",
] as const;
type Reason = (typeof REASONS)[number];
const reasonOf = (r: string | null): Reason => REASONS.find((known) => known === r) ?? "failed";

const narrow = () => window.matchMedia("(max-width: 559px)").matches;

interface AssistantPanelProps {
  readonly open: boolean;
  /** The API's report on the local LLM, or null while unknown or when the API is not there. */
  readonly health: AssistantHealth | null;
  /** Whether the API answered: null while asking, false when this guide runs without it. */
  readonly reachable: boolean | null;
  readonly onClose: () => void;
}

// The day PhD Radrigan last waved (Etapa 13.10): he waves at the first sight of the day.
const SEEN_DAY_KEY = "firmlab-radrigan-day";
const readSeenDay = (): string | null => {
  try {
    return localStorage.getItem(SEEN_DAY_KEY);
  } catch {
    return null;
  }
};
const writeSeenDay = (day: string) => {
  try {
    localStorage.setItem(SEEN_DAY_KEY, day);
  } catch {
    // Private mode: he waves again next time, which is harmless.
  }
};

/**
 * PhD Radrigan's chat: a non-modal <dialog> at the inline end (a full-screen sheet on phones), so the
 * student can read a cited section beside it. Answers stream in; every [n] links to the place in
 * the course it came from, and "Where to look" lists platform pages for the active board.
 */
export default function AssistantPanel({ open, health, reachable, onClose }: AssistantPanelProps) {
  const { t } = useTranslation("assistant");
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [chosenMode, setMode] = useState<"tutor" | "direct">("tutor");
  // Etapa 24.5: in Colegio (its pages, or a Colegio reader anywhere) the tutor follows Colegio's
  // rules and is always in tutor mode.
  const { pathname } = useLocation();
  const section = useChosenSection();
  const nivel = pathname.startsWith("/colegio") || (fixedSection() ?? section) === "colegio" ? "colegio" : "universidad";
  const mode = nivel === "colegio" ? "tutor" : chosenMode;
  const [question, setQuestion] = useState("");
  // Etapa 11.5: the board is context that ranks its material first, never a filter; the student
  // can drop it for a question about something else.
  const [withBoard, setWithBoard] = useState(true);
  // Listening: the question box has focus and text in it.
  const [focused, setFocused] = useState(false);
  const moment = usePlayingMoment();
  const chat = useAssistantChat();
  const locale = useLocale();
  const screen = usePublishedScreen();
  const board = useActiveBoard();

  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (open && !box.open) {
      box.show();
      const today = dayStamp(new Date());
      if (firstSightToday(readSeenDay(), today)) {
        writeSeenDay(today);
        avatarMoments.play("waving");
      }
      (input.current ?? box.querySelector<HTMLElement>("button"))?.focus();
    } else if (!open && box.open) {
      box.close();
    }
  }, [open]);

  // Keep the newest answer in view while it streams.
  const last = chat.exchanges.at(-1);
  const lastLength = last ? last.answer.length + last.sources.length + last.links.length : 0;
  useEffect(() => {
    const box = log.current;
    if (box && lastLength > 0) box.scrollTop = box.scrollHeight;
  }, [lastLength]);

  const state = avatarState({
    online: health?.enabled === true,
    typing: focused && question.trim().length > 0,
    waiting: last?.status === "searching" || (last?.status === "answering" && !last.answer),
    streaming: last?.status === "answering" && last.answer.length > 0,
    moment,
    now: moment?.at ?? 0,
  });
  const shared = [
    lessonOfRoute(pathname) ? t("context.lesson", { lesson: lessonOfRoute(pathname) }) : null,
    screen.serial ? t("context.serial") : null,
    screen.build ? t("context.build") : null,
    screen.drc ? t("context.drc") : null,
    screen.step ? t("context.step") : null,
    screen.project ? t("context.project") : null,
    screen.i2c ? t("context.i2c") : null,
    screen.diagnosis ? t("context.diagnosis") : null,
  ].filter((s): s is string => s !== null);

  const ask = (q: string) => {
    if (q.length < 2 || chat.busy) return;
    setQuestion("");
    void chat.ask({
      question: q,
      locale,
      mode,
      nivel,
      context: {
        route: pathname,
        title: document.querySelector("main h1")?.textContent?.trim().slice(0, 200) ?? "",
        lesson: lessonOfRoute(pathname),
        board: withBoard ? board.id : "",
        boardName: withBoard ? board.name : "",
        serial: screen.serial,
        build: screen.build,
        drc: screen.drc,
        step: screen.step,
        project: screen.project,
        i2c: screen.i2c,
        diagnosis: screen.diagnosis,
      },
    });
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    ask(question.trim());
  };
  const onFollow = () => {
    if (narrow()) onClose();
  };

  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className={styles.head}>
        <DrSieteAvatar state={state} size={88} />
        <div className={styles.who}>
          <h2 id={`${id}-title`} className={styles.title}>
            {t("title")}
          </h2>
          <p className={styles.state} role="status" data-state={state}>
            <span className={styles.dot} aria-hidden="true" />
            {t(`state.${state}`)}
          </p>
        </div>
        <button type="button" className={styles.iconButton} aria-label={t("close")} onClick={onClose}>
          <Icon name="close" size={20} />
        </button>
      </div>

      {health?.enabled ? (
        <>
          <div className={styles.controls}>
            {nivel === "colegio" ? null : (
              <ChoiceGroup
                label={t("mode.label")}
                choices={[
                  { key: "tutor", label: t("mode.tutor") },
                  { key: "direct", label: t("mode.direct") },
                ]}
                value={mode}
                onChange={setMode}
              />
            )}
            {chat.exchanges.length > 0 ? (
              <button type="button" className={styles.textButton} onClick={chat.clear}>
                {t("clear")}
              </button>
            ) : null}
          </div>
          <p className={styles.hint}>{nivel === "colegio" ? t("mode.colegioHint") : mode === "tutor" ? t("mode.tutorHint") : t("mode.directHint")}</p>
          <div ref={log} className={styles.log} aria-live="polite" aria-busy={chat.busy}>
            {chat.exchanges.length === 0 ? (
              <div className={styles.welcome}>
                <p>{t("welcome", { board: board.name })}</p>
                <p className={styles.startersLabel}>{t("startersLabel")}</p>
                <ul className={styles.starters}>
                  {starterKeys(pathname, nivel).map((key) => (
                    <li key={key}>
                      <button type="button" className={styles.starter} onClick={() => ask(t(`starters.${key}`, { board: board.name }))}>
                        {t(`starters.${key}`, { board: board.name })}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {chat.exchanges.map((exchange) => (
              <ExchangeView key={exchange.id} exchange={exchange} onFollow={onFollow} />
            ))}
          </div>
          <form className={styles.form} onSubmit={send}>
            <div className={styles.context}>
              {withBoard ? (
                <span className={styles.chip}>
                  {t("context.board", { board: board.name })}
                  <button
                    type="button"
                    className={styles.chipRemove}
                    aria-label={t("context.removeBoard")}
                    title={t("context.removeBoard")}
                    onClick={() => setWithBoard(false)}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </span>
              ) : (
                <button type="button" className={styles.chipRestore} onClick={() => setWithBoard(true)}>
                  {t("context.noBoard")} · {t("context.restoreBoard")}
                </button>
              )}
              {shared.length > 0 ? <span>{t("context.shared", { list: shared.join(" · ") })}</span> : null}
            </div>
            <label htmlFor={`${id}-q`} className={styles.visuallyHidden}>
              {t("question")}
            </label>
            <div className={styles.row}>
              <textarea
                id={`${id}-q`}
                ref={input}
                className={styles.input}
                rows={2}
                maxLength={1000}
                value={question}
                placeholder={t("placeholder")}
                onChange={(e) => setQuestion(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              {chat.busy ? (
                <button type="button" className={styles.send} onClick={chat.stop}>
                  {t("stop")}
                </button>
              ) : (
                <button type="submit" className={styles.send} disabled={question.trim().length < 2}>
                  {t("send")}
                </button>
              )}
            </div>
            <p className={styles.model}>
              {t("model", { model: health.model })}
              {health.device ? ` · ${t(`device.${health.device}`, { backend: health.backend ?? "cpu" })}` : ""}
            </p>
          </form>
        </>
      ) : reachable === null ? (
        <p className={styles.status}>{t("state.connecting")}</p>
      ) : health ? (
        <Setup health={health} onFollow={onFollow} />
      ) : (
        <Unavailable onFollow={onFollow} />
      )}
    </dialog>
  );
}

function ExchangeView({ exchange, onFollow }: { readonly exchange: Exchange; readonly onFollow: () => void }) {
  const { t } = useTranslation("assistant");
  const byNumber = new Map(exchange.sources.map((s) => [s.n, s]));
  const segments = segmentAnswer(exchange.answer, exchange.sources.length);
  const cited = new Set(segments.flatMap((s) => (s.kind === "cite" ? [s.n] : [])));
  const waiting = exchange.status === "searching" || (exchange.status === "answering" && !exchange.answer);
  const offTopic = exchange.refused === "off_topic" || exchange.refused === "instructions";
  return (
    <article className={styles.exchange}>
      <p className={styles.question}>{exchange.question}</p>
      {waiting ? (
        <p className={styles.status} role="status">
          {exchange.place !== undefined
            ? t("status.queued", { count: exchange.place })
            : exchange.status === "searching"
              ? t("status.searching")
              : t("status.reading")}
        </p>
      ) : null}
      {exchange.answer ? (
        <div className={styles.reply}>
          <img src={radriganBust} alt="" className={styles.replyFace} width={44} height={32} />
          <div className={styles.answer}>
          {splitAnswer(exchange.answer).map((part, p) =>
            part.kind === "code" ? (
              <ExampleCode key={p} code={part.code} language={part.language} source={exchange.links[0]} onFollow={onFollow} />
            ) : (
              <p key={p} className={styles.prose}>
                {segmentAnswer(part.text, exchange.sources.length).map((s, i) =>
                  s.kind === "cite" ? (
                    <Cite key={i} source={byNumber.get(s.n)} n={s.n} onFollow={onFollow} />
                  ) : (
                    <Marked key={i} text={s.text} />
                  ),
                )}
              </p>
            ),
          )}
          </div>
        </div>
      ) : null}
      {exchange.status === "stopped" ? <p className={styles.status}>{t("status.stopped")}</p> : null}
      {exchange.status === "error" ? (
        <p className={styles.error} role="alert">
          <Icon name="warning" size={15} /> {t(`errors.${reasonOf(exchange.error)}`)}
        </p>
      ) : null}
      {exchange.status === "done" && exchange.uncited && !exchange.refused ? (
        <p className={styles.warning}>
          <Icon name="warning" size={15} /> {t("uncited")}
        </p>
      ) : null}
      {exchange.links.length > 0 ? <WhereToLook links={exchange.links} onFollow={onFollow} /> : null}
      {exchange.sources.length > 0 && !offTopic ? (
        <details className={styles.sources}>
          <summary>{t("sources", { count: exchange.sources.length })}</summary>
          <ol>
            {exchange.sources.map((s) => (
              <li key={s.n} value={s.n} className={cited.has(s.n) ? styles.cited : undefined}>
                {s.url ? (
                  <Link to={s.url} title={s.title} onClick={onFollow}>
                    {shortTitle(s.title)}
                  </Link>
                ) : (
                  <span title={s.title}>{shortTitle(s.title)}</span>
                )}
                <span className={styles.kind}>{t(`kind.${kindOf(s.kind)}`)}</span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </article>
  );
}

const KINDS = ["theory", "lab", "help", "page"] as const;
const kindOf = (kind: string): (typeof KINDS)[number] => KINDS.find((k) => k === kind) ?? "theory";

/** Up to three platform pages, chosen and checked by the server against the route catalog. */
function WhereToLook({ links, onFollow }: { readonly links: readonly PlatformLink[]; readonly onFollow: () => void }) {
  const { t } = useTranslation("assistant");
  return (
    <nav className={styles.where} aria-label={t("where")}>
      <p className={styles.whereLabel}>{t("where")}</p>
      <ul>
        {links.map((link) => (
          <li key={link.route}>
            <Link to={link.route} onClick={onFollow}>
              <Icon name="arrow" size={14} /> {link.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Cite({ source, n, onFollow }: { readonly source: Source | undefined; readonly n: number; readonly onFollow: () => void }) {
  const { t } = useTranslation("assistant");
  const label = t("cite", { n, title: source?.title ?? "" });
  if (!source?.url) {
    return (
      <span className={styles.cite} title={label}>
        {n}
      </span>
    );
  }
  return (
    <Link to={source.url} className={styles.cite} aria-label={label} title={label} onClick={onFollow}>
      {n}
    </Link>
  );
}

function Marked({ text }: { readonly text: string }) {
  return inlineMarks(text).map((m, i) =>
    m.kind === "strong" ? (
      <strong key={i}>{m.text}</strong>
    ) : m.kind === "code" ? (
      <code key={i}>{m.text}</code>
    ) : (
      <span key={i}>{m.text}</span>
    ),
  );
}

/** This guide runs without its API (a static copy): PhD Radrigan is not here, the help is. */
function Unavailable({ onFollow }: { readonly onFollow: () => void }) {
  const { t } = useTranslation("assistant");
  return (
    <div className={styles.setup}>
      <p>{t("unavailable.text")}</p>
      <p>{t("unavailable.meanwhile")}</p>
      <ul className={styles.helpLinks}>
        <li>
          <Link to="/help" onClick={onFollow}>
            {t("unavailable.help")}
          </Link>
        </li>
        <li>
          <Link to="/help/assistant" onClick={onFollow}>
            {t("unavailable.about")}
          </Link>
        </li>
      </ul>
    </div>
  );
}

/** The LLM is off, lacks a model or has no index: what to run, in order. */
function Setup({ health, onFollow }: { readonly health: AssistantHealth; readonly onFollow: () => void }) {
  const { t } = useTranslation("assistant");
  const needModels = !health.llm || health.missing.length > 0;
  const needIndex = health.index === null || health.index.model !== health.embedModel;
  return (
    <div className={styles.setup}>
      <p>{health.llm ? t("setup.partial") : t("setup.off")}</p>
      <ol>
        {needModels ? (
          <li>
            <p>{t("setup.models", { models: `${health.embedModel}, ${health.model}` })}</p>
            <CopyCommand command="make assistant-models" compact />
          </li>
        ) : null}
        {needIndex ? (
          <li>
            <p>{t("setup.index")}</p>
            <CopyCommand command="make assistant-index" compact />
          </li>
        ) : null}
        <li>
          <p>{t("setup.run")}</p>
          <CopyCommand command="make web-ai" compact />
        </li>
      </ol>
      <p className={styles.hint}>{t("setup.privacy")}</p>
      <p>
        <Link to="/help/assistant" onClick={onFollow}>
          {t("unavailable.about")}
        </Link>
      </p>
    </div>
  );
}
