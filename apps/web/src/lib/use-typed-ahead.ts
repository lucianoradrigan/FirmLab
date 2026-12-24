import { useState } from "react";
import { useLocation, useNavigationType, useSearchParams } from "react-router";

/**
 * What the reader typed in boxes whose text lives in the URL (?q=…, ?current=…), until the URL says it.
 * The URL lands after the keystroke, later still on a busy computer: a box that showed only the URL put
 * the old text back meanwhile, and clearing 2.5 to type 5 gave 2.55 (C2.1). What was typed counts until
 * the URL says the same, or until the reader goes to another address.
 *
 * `typed[name] ?? params.get(name)` is the box's text; `note(name, text)` returns every text still on
 * its way, to be written to the URL together. An empty box may be written as no parameter at all.
 */
export function useTypedAhead(): readonly [Readonly<Record<string, string>>, (name: string, text: string) => Readonly<Record<string, string>>] {
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const [params] = useSearchParams();
  const { key } = useLocation();
  const byTyping = useNavigationType() === "REPLACE";
  const [landed, setLanded] = useState(key);
  let shown = typed;
  if (key !== landed) {
    setLanded(key);
    if (!byTyping || Object.entries(typed).every(([name, text]) => params.get(name) === text)) setTyped((shown = {}));
  }
  const note = (name: string, text: string) => {
    const next = { ...typed, [name]: text };
    setTyped(next);
    return next;
  };
  return [shown, note];
}
