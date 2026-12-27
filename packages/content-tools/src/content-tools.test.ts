import { describe, expect, it } from "vitest";
import { mathLines, slug } from "./convert.ts";
import { captionedDrawings, countSectioning, plainColumns, stripComment, tikzAlt } from "./latex.ts";

describe("latex", () => {
  it("strips comments but not escaped percent signs", () => {
    expect(stripComment(String.raw`50\% duty % a comment`)).toBe(String.raw`50\% duty `);
  });

  it("counts sectioning commands outside comments and the preamble", () => {
    const tex = String.raw`\section{Not counted}
\begin{document}
\part{P}\chapter*{C}\section{S} \subsection[short]{Long}
% \section{commented}
\subsubsection{X}
\end{document}`;
    expect(countSectioning(tex)).toBe(5);
  });

  it("describes a TikZ drawing by its node labels", () => {
    const src = String.raw`\begin{tikzpicture}
\node[b] (n0) {GPIO edge};
\node[b,right=of n0] (n1) {ISR-safe\\queue};
\draw (n0) -- (n1) node[midway,above]{\textbf{50\,\%}};
\end{tikzpicture}`;
    expect(tikzAlt(src)).toBe("Diagram: GPIO edge, ISR-safe queue, 50 %");
    expect(tikzAlt(String.raw`\begin{tikzpicture}\draw (0,0)--(1,1);\end{tikzpicture}`)).toBe("Diagram");
  });
});

describe("a drawing's caption", () => {
  it("stays with the drawing, with its label, also after the centre", () => {
    const image = String.raw`\includegraphics{@tikz/ab12.svg}`;
    expect(captionedDrawings(String.raw`a ${image}
\captionof{figure}{Loss of 7\,W, \emph{not measured}.}\label{fig:x}
b`)).toBe(String.raw`a \begin{figure}${image}\caption{Loss of 7\,W, \emph{not measured}.\label{fig:x}}\end{figure}
b`);
    expect(captionedDrawings(`${image}\n\\end{center}\n\\captionof{figure}{T}`)).toBe(
      `\\begin{figure}${image}\\caption{T}\\end{figure}\n\\end{center}\n`,
    );
    expect(captionedDrawings(String.raw`${image} text \captionof{table}{T}`)).toBe(String.raw`${image} text \captionof{table}{T}`);
  });
});

describe("a table's columns", () => {
  it("lose their alignment, which would eat a cell's first digit", () => {
    expect(plainColumns(String.raw`\begin{tabular}{>{\centering\arraybackslash}p{2cm}l}2-layer & x`)).toBe(
      String.raw`\begin{tabular}{p{2cm}l}2-layer & x`,
    );
  });
});

describe("convert helpers", () => {
  it("makes short, stable ids cut between words", () => {
    expect(slug("ESP-21 – GPIO interrupt to a bounded FreeRTOS queue")).toBe("esp-21-gpio-interrupt-to-a-bounded-freertos-queue");
    expect(slug("Señal y ruido")).toBe("senal-y-ruido");
    const long = slug("Raspberry Pi 5 and Zero 2 W hardware architecture and board level engineering review");
    expect(long.length).toBeLessThanOrEqual(64);
    expect(long.endsWith("-")).toBe(false);
    expect("raspberry-pi-5-and-zero-2-w-hardware-architecture-and-board-level-engineering".startsWith(long)).toBe(true);
  });

  it("splits aligned maths into numbered lines, not inside matrices", () => {
    expect(mathLines(String.raw`a &= b \\ c &= \begin{bmatrix} 1 \\ 2 \end{bmatrix}`)).toHaveLength(2);
    expect(mathLines(String.raw`\begin{aligned} a &= b \\ c &= \begin{bmatrix} 1 \\ 2 \end{bmatrix} \end{aligned}`)).toHaveLength(2);
    expect(mathLines("V = IR")).toEqual(["V = IR"]);
  });
});
