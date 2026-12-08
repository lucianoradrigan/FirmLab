// The Pyodide the site serves (npm pyodide, pinned in package.json): its files live at
// pyodide/<version>/ beside the page, so a new version never meets an old cached file.
export const PYODIDE_VERSION = "314.0.8";

export const pyodideIndex = (base: string): string => new URL(`pyodide/${PYODIDE_VERSION}/`, base).href;
