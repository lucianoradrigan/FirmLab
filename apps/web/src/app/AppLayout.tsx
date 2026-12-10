import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, Outlet, ScrollRestoration, useLocation, useNavigation } from "react-router";
import { BRAND } from "@/config/brand";
import { AboutDialog } from "@/features/about/AboutDialog";
import { AssistantLauncher } from "@/features/assistant/AssistantLauncher";
import { LanguageMenu } from "@/features/language/LanguageMenu";
import { SettingsLink } from "@/features/settings/SettingsLink";
import { ThemeToggle } from "@/features/theme/ThemeToggle";
import { runsEspLabsKit } from "@/domain/board";
import { useActiveBoard } from "@/platform/board-store";
import { BoardContext } from "@/platform/use-board";
import { BackToTop } from "@/ui/BackToTop";
import { Icon, type IconName } from "@/ui/Icon";
import styles from "./AppLayout.module.css";
import { isNewUntil } from "./new-badge";
import { prefetchChip } from "./prefetch-chip";

const SECTIONS = [
  { to: "/lessons", key: "labs", icon: "board", match: /^\/(lessons|tracks|integration)/ },
  // Shipped 25 Oct 2026: marked new for three days.
  { to: "/datasheet", key: "chip", icon: "chip", match: /^\/datasheet/, newUntil: "2026-10-28" },
  { to: "/theory", key: "theory", icon: "book", match: /^\/theory/ },
  { to: "/pcb", key: "pcb", icon: "wire", match: /^\/pcb/ },
  { to: "/boards", key: "boards", icon: "module", match: /^\/boards/ },
] as const satisfies readonly {
  to: string;
  key: string;
  icon: IconName;
  match: RegExp;
  newUntil?: string;
}[];

/** A slim top bar, the page, and a footnote. Shared by every route. */
export function AppLayout() {
  const navigation = useNavigation();
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const board = useActiveBoard();
  return (
    <BoardContext value={board}>
      <div className={styles.wrap}>
        {/* The hash router owns location.hash, so the skip link moves focus itself. */}
        <a
          className={styles.skip}
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById("main")?.focus();
          }}
        >
          {t("layout.skip")}
        </a>
        {navigation.state !== "idle" ? (
          <div className={styles.progress} role="progressbar" aria-label={t("layout.loading")} />
        ) : null}
        <header className={styles.top}>
          <Link to="/" className={styles.brand}>
            <span className={styles.mark} aria-hidden="true">
              <Icon name="chip" size={20} />
            </span>
            <span>
              <span className={styles.eyebrow}>{t("brand.subtitle")}</span>
              <span className={styles.name}>
                {BRAND.wordmark[0]}
                <span className={styles.part}>{BRAND.wordmark[1]}</span>
              </span>
            </span>
          </Link>
          <nav aria-label={t("layout.sections")} className={styles.sections}>
            {SECTIONS.map((s) => {
              const here = s.match.test(pathname);
              return (
                <Link
                  key={s.to}
                  to={s.to}
                  onPointerEnter={s.key === "chip" ? prefetchChip : undefined}
                  onFocus={s.key === "chip" ? prefetchChip : undefined}
                  aria-current={here ? (pathname === s.to ? "page" : "true") : undefined}
                  title={t(`layout.navHint.${s.key}`)}
                >
                  <Icon name={s.icon} size={17} />
                  <span className={styles.navLabel}>{t(`layout.nav.${s.key}`)}</span>
                  {"newUntil" in s && isNewUntil(s.newUntil) ? (
                    <span className={styles.newBadge}>{t("layout.new")}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div className={styles.tools}>
            <AboutDialog />
            <ThemeToggle />
            <LanguageMenu />
            <SettingsLink />
          </div>
        </header>
        <main id="main" tabIndex={-1} className={styles.main}>
          <Outlet />
        </main>
        <AssistantLauncher />
        <p className={styles.foot}>
          {runsEspLabsKit(board)
            ? t("layout.footnote")
            : t("layout.footnoteBoard", { board: board.display.short })}{" "}
          <Link to="/resources">{t("study.resources")}</Link> · <Link to="/parts">{t("layout.partsLink")}</Link> · <Link to="/help">{t("layout.helpLink")}</Link>
        </p>
        <p className={styles.credit}>
          <Trans
            t={t}
            i18nKey="layout.credit"
            components={{ link: <UpstreamLink /> }}
          />
        </p>
        <BackToTop />
        <ScrollRestoration />
      </div>
    </BoardContext>
  );
}

/** Trans fills in the link text ("ESP32 Labs") from the catalogue. */
function UpstreamLink({ children }: { children?: ReactNode }) {
  return (
    <a href={BRAND.upstream.url} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
