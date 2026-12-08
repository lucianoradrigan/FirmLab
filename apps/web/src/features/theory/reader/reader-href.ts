// #/theory/:book/:chapter?view=book|web — the reader's one route. Web view is what the assistant
// and the cross-references link to (with ?at=<anchor>); Book view is the default otherwise.

export type View = "book" | "web";

export const readerHref = (course: string, unit: string | null, view: View, at?: string): string => {
  const params = new URLSearchParams();
  params.set("view", view);
  if (at) params.set("at", at);
  return `/theory/${course}${unit ? `/${unit}` : ""}?${params.toString()}`;
};

/** The view a link asks for: explicit, else Web for a link to an anchor or without a PDF, else Book. */
export function viewOf(asked: string | null, at: string | null, hasBook: boolean): View {
  if (asked === "web" || !hasBook) return "web";
  if (asked === "book") return "book";
  return at ? "web" : "book";
}
