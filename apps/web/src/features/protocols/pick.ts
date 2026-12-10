/** A pack's own en/es text in the reader's language (other languages read the English). */
export const pickLang = (language: string): "en" | "es" => (language.startsWith("es") ? "es" : "en");
