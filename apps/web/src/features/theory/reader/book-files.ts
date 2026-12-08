import { queryOptions } from "@tanstack/react-query";
import * as z from "zod/mini";

// The handbooks' PDFs (make theory-pdf, public variant), served beside the app at theory-pdf/:
// a manifest, each book's PDF, and the page of each of its units (from the PDF's outline).

const Manifest = z.object({
  variant: z.literal("public"),
  books: z.array(z.object({ id: z.string(), file: z.string(), pages: z.number(), bytes: z.number() })),
});
export type BookFiles = z.infer<typeof Manifest>["books"][number];
/** unit id → [page, heading height on the page in PDF units (null: the top)] */
const Pages = z.record(z.string(), z.tuple([z.number(), z.nullable(z.number())]));
export type Place = readonly [page: number, top: number | null];

export const bookUrl = (file: string): string => new URL(`theory-pdf/${file}`, document.baseURI).href;

async function json<T>(file: string, schema: z.ZodMiniType<T>, signal?: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(bookUrl(file), { signal, cache: "no-cache" });
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null;
    const parsed = schema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The book's PDF and its unit pages, or null when this build has no PDF for it. */
export const bookQuery = (course: string) =>
  queryOptions({
    queryKey: ["theory", course, "pdf"] as const,
    queryFn: async ({ signal }) => {
      const manifest = await json("manifest.json", Manifest, signal);
      const book = manifest?.books.find((b) => b.id === course);
      if (!book) return null;
      const pages = (await json(`${course}.pages.json`, Pages, signal)) ?? {};
      return { ...book, url: bookUrl(book.file), pages };
    },
    staleTime: 5 * 60_000,
    retry: false,
  });

export type Book = NonNullable<Awaited<ReturnType<NonNullable<ReturnType<typeof bookQuery>["queryFn"]>>>>;

/** The unit a page belongs to: the last unit (in reading order) that starts on or before it. */
export function unitAtPage(order: readonly string[], pages: Readonly<Record<string, Place>>, page: number): string | null {
  let found: string | null = null;
  for (const id of order) {
    const start = pages[id]?.[0];
    if (start === undefined) continue;
    if (start > page) break;
    found = id;
  }
  return found;
}
