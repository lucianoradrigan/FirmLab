import type { Block, Cell } from "@firmlab/pack-schema/theory";
import { useTranslation } from "react-i18next";
import { ScrollBox } from "@/ui/ScrollBox";
import { useCourse } from "./course-context";
import { mediaUrl } from "./data";
import { TexMath } from "./TexMath";
import { TheoryInline } from "./TheoryInline";
import styles from "./theory.module.css";

/** DOM ids of a unit's places (headings, figures, equations, tables): what cross-references point at. */
export const placeId = (anchor: string) => `th-${anchor}`;

/** The look of a handbook box, from its LaTeX environment. */
const TONE: Readonly<Record<string, "lab" | "warn" | "rule" | "info">> = {
  labbox: "lab",
  labtask: "lab",
  kicadbox: "lab",
  warningbox: "warn",
  commonmistake: "warn",
  engineeringrule: "rule",
  takeaway: "rule",
  learningoutcomes: "rule",
};

export function TheoryBlocks({ blocks }: { blocks: readonly Block[] }) {
  return blocks.map((b, i) => <TheoryBlock key={i} block={b} />);
}

function TheoryBlock({ block }: { block: Block }) {
  const { t } = useTranslation("theory");
  switch (block.t) {
    case "h": {
      const Tag = (["h3", "h4", "h5"] as const)[block.level - 1] ?? "h5";
      return (
        <Tag id={block.id ? placeId(block.id) : undefined} className={styles.heading} tabIndex={-1}>
          {block.n ? <span className={styles.number}>{block.n}</span> : null}
          <TheoryInline nodes={block.c} />
        </Tag>
      );
    }
    case "p":
      return (
        <p>
          <TheoryInline nodes={block.c} />
        </p>
      );
    case "list": {
      const items = block.items.map((item, i) => (
        <li key={i}>
          <TheoryBlocks blocks={item} />
        </li>
      ));
      return block.ordered ? (
        <ol className={styles.list} start={block.start}>
          {items}
        </ol>
      ) : (
        <ul className={styles.list}>{items}</ul>
      );
    }
    case "code":
      return (
        <pre className={styles.pre} data-lang={block.lang}>
          <code>{block.v}</code>
        </pre>
      );
    case "math":
      return (
        <div id={block.id ? placeId(block.id) : undefined} className={styles.equation}>
          <TexMath tex={block.v} display />
          {block.n ? <span className={styles.eqNumber}>({block.n})</span> : null}
        </div>
      );
    case "fig":
      return <Figure block={block} />;
    case "table":
      return (
        <figure id={block.id ? placeId(block.id) : undefined} className={styles.tableFigure}>
          {block.caption ? (
            <figcaption>
              {block.n ? <b>{t("table", { n: block.n })} </b> : null}
              <TheoryInline nodes={block.caption} />
            </figcaption>
          ) : null}
          {/* Wide tables scroll inside their frame, never the page. */}
          <ScrollBox label={t("tableScroll")}>
            <table className={styles.table}>
              {block.head.length ? (
                <thead>
                  {block.head.map((row, i) => (
                    <tr key={i}>{row.map((cell, j) => <TableCell key={j} cell={cell} head />)}</tr>
                  ))}
                </thead>
              ) : null}
              <tbody>
                {block.rows.map((row, i) => (
                  <tr key={i}>{row.map((cell, j) => <TableCell key={j} cell={cell} />)}</tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
        </figure>
      );
    case "box":
      return (
        <aside className={styles.box} data-tone={TONE[block.kind] ?? "info"}>
          {block.title ? (
            <p className={styles.boxTitle}>
              <TheoryInline nodes={block.title} />
            </p>
          ) : null}
          <TheoryBlocks blocks={block.c} />
        </aside>
      );
    case "quote":
      return (
        <blockquote className={styles.quote}>
          <TheoryBlocks blocks={block.c} />
        </blockquote>
      );
    case "defs":
      return (
        <dl className={styles.defs}>
          {block.items.map((d, i) => (
            <div key={i}>
              <dt>
                <TheoryInline nodes={d.term} />
              </dt>
              <dd>
                <TheoryBlocks blocks={d.c} />
              </dd>
            </div>
          ))}
        </dl>
      );
    case "hr":
      return <hr className={styles.rule} />;
  }
}

function TableCell({ cell, head = false }: { cell: Cell; head?: boolean }) {
  const Tag = head ? "th" : "td";
  return (
    <Tag colSpan={cell.cs} rowSpan={cell.rs}>
      <TheoryBlocks blocks={cell.c} />
    </Tag>
  );
}

function Figure({ block }: { block: Extract<Block, { t: "fig" }> }) {
  const course = useCourse();
  const { t } = useTranslation(["theory", "common"]);
  // Drawings (TikZ) and the handbook's figures were made for a white page: they sit on paper.
  return (
    <figure id={block.id ? placeId(block.id) : undefined} className={styles.figure}>
      {block.src ? (
        <>
          <img
            src={mediaUrl(course, block.src)}
            alt={block.alt}
            loading="lazy"
            decoding="async"
            className={styles.paper}
            data-kind={block.src.startsWith("theory/figures/") ? "drawing" : "image"}
          />
          <a href={mediaUrl(course, block.src)} target="_blank" rel="noreferrer">
            {t("common:study.openFigure")}
          </a>
        </>
      ) : (
        <div className={styles.missing} role="img" aria-label={block.alt}>
          {t(block.missing === "tikz" ? "figure.tikz" : "figure.excluded")}
        </div>
      )}
      {block.caption ? (
        <figcaption>
          {block.n ? <b>{t("figure.label", { n: block.n })} </b> : null}
          <TheoryInline nodes={block.caption} />
        </figcaption>
      ) : null}
    </figure>
  );
}
