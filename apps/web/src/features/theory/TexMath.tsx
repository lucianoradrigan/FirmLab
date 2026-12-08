import katex from "katex";
import "katex/dist/katex.min.css";
import styles from "./theory.module.css";

// TeX from the handbooks, typeset by KaTeX. `trust: false` (the default) keeps \href and friends
// off, so the output is only KaTeX's own markup; an expression KaTeX cannot parse is shown as its
// source in the error colour instead of breaking the page.
const OPTIONS = { throwOnError: false, strict: "ignore", output: "htmlAndMathml" } as const;

export function TexMath({ tex, display = false }: { tex: string; display?: boolean }) {
  const typeset = (el: HTMLElement | null) => {
    if (el) katex.render(tex, el, { ...OPTIONS, displayMode: display });
  };
  return display ? (
    <div ref={typeset} className={styles.mathDisplay} />
  ) : (
    <span ref={typeset} className={styles.mathInline} />
  );
}
