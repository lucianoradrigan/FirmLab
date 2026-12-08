import type { Inline } from "@embedded-ia/pack-schema/theory";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useCourse } from "./course-context";
import { mediaUrl, webUnitHref } from "./data";
import { TexMath } from "./TexMath";
import styles from "./theory.module.css";

/** A handbook's running text: emphasis, code, maths, links and cross-references. */
export function TheoryInline({ nodes }: { nodes: readonly Inline[] }) {
  return nodes.map((node, i) => <InlineNode key={i} node={node} />);
}

function InlineNode({ node }: { node: Inline }) {
  switch (node.t) {
    case "text":
      return node.v;
    case "b":
      return (
        <b>
          <TheoryInline nodes={node.c} />
        </b>
      );
    case "i":
      return (
        <i>
          <TheoryInline nodes={node.c} />
        </i>
      );
    case "u":
      return (
        <u>
          <TheoryInline nodes={node.c} />
        </u>
      );
    case "sup":
      return (
        <sup>
          <TheoryInline nodes={node.c} />
        </sup>
      );
    case "sub":
      return (
        <sub>
          <TheoryInline nodes={node.c} />
        </sub>
      );
    case "code":
      return <code className={styles.code}>{node.v}</code>;
    case "math":
      return <TexMath tex={node.v} />;
    case "br":
      return <br />;
    case "link":
      return <ExternalLink href={node.href} nodes={node.c} />;
    case "xref":
      return <CrossRef unit={node.unit} anchor={node.anchor} nodes={node.c} />;
    case "fn":
      return (
        <sup className={styles.fn}>
          <a href={`#th-fn-${node.n}`} onClick={jumpToNote}>
            {node.n}
          </a>
        </sup>
      );
  }
}

// The router owns the URL's hash: a footnote marker scrolls instead of navigating.
function jumpToNote(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault();
  const id = event.currentTarget.getAttribute("href")?.slice(1) ?? "";
  document.getElementById(id)?.scrollIntoView({ block: "center" });
}

function ExternalLink({ href, nodes }: { href: string; nodes: readonly Inline[] }) {
  const course = useCourse();
  const { t } = useTranslation("theory");
  const url = href.startsWith("media:") ? mediaUrl(course, href.slice("media:".length)) : href;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={styles.link}>
      <TheoryInline nodes={nodes} />
      <span className="visually-hidden"> {t("newTab")}</span>
    </a>
  );
}

function CrossRef({ unit, anchor, nodes }: { unit: string; anchor?: string; nodes: readonly Inline[] }) {
  const course = useCourse();
  return (
    <Link to={webUnitHref(course, unit, anchor)} className={styles.xref}>
      <TheoryInline nodes={nodes} />
    </Link>
  );
}
