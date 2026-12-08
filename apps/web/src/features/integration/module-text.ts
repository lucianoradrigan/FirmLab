import { useTranslation } from "react-i18next";

/** A catalogue part's name and description in the reader's language (integration:catalog.<id>), keyed by data. */
export function useModuleText() {
  const { t } = useTranslation("integration");
  const plain = t as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  return {
    name: (id: string) => plain(`catalog.${id}.name`, { defaultValue: id }),
    description: (id: string) => plain(`catalog.${id}.description`, { defaultValue: "" }),
  };
}
