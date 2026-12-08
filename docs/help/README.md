# Platform help (`docs/help/`)

Short guides on how to use Embedded IA, one Markdown file per topic and language
(`en/<id>.md`, `es/<id>.md`, same ids). They are:

- shown in the web at `#/help` and `#/help/<id>` (`apps/web/src/features/help/`);
- indexed by the assistant, so PhD Radrigan can answer "how do I…?" and link to the page;
- listed in the route catalog (`packs/routes/catalog.json`).

Format: a front matter with `title` and `summary`, then plain Markdown: `##` headings, paragraphs,
`-` and `1.` lists, `**bold**`, `` `code` `` (names only, never code to copy) and links to platform
routes written as `[text](#/route)`. A test checks that every link points to a route in the catalog
and that both languages have the same pages.
