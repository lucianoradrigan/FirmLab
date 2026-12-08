import { Fragment, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation } from "react-router";
import { BOOK_PATH } from "@/features/reference/book/book-url";
import { useActiveBoard } from "@/platform/board-store";
import { useChipContent } from "./hooks/use-chip-content";
import { useChipCoverage } from "./hooks/use-chip-coverage";
import { ChipNav } from "./ui/ChipNav";
import { ModeSwitch } from "./ui/ModeSwitch";
import styles from "./pages/page.module.css";

/**
 * The chip section's frame: explore or read, then (exploring) the page pills with their coverage
 * meters, then the page.
 */
export function ChipSection() {
  const { t } = useTranslation();
  const { about, blocks } = useChipContent();
  const { coverage } = useChipCoverage(blocks);
  const reading = useLocation().pathname.startsWith(BOOK_PATH);
  const board = useActiveBoard();
  return (
    <div className={styles.section}>
      {about.book ? <ModeSwitch /> : null}
      {reading ? null : <ChipNav chip={about.name} blocks={blocks} coverage={coverage} />}
      <Suspense fallback={<p className="visually-hidden">{t("app.loading")}</p>}>
        {/* Etapa 15.1: each 3D stage builds its scene once, so a board switch remounts the page and
            every scene (descent, die, bus) is built anew for the new board; the old ones are disposed. */}
        <Fragment key={board.id}>
          <Outlet />
        </Fragment>
      </Suspense>
    </div>
  );
}
