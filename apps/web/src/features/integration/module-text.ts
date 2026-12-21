import { useTranslation } from "react-i18next";
import { getModule } from "@/platform/module-registry";
import { useUserParts } from "@/platform/user-parts";

/**
 * A catalogue part's name and description in the reader's language (integration:catalog.<id>), keyed
 * by data; a part added from the platform has no translation: its own name and description.
 */
export function useModuleText() {
  const { t } = useTranslation("integration");
  useUserParts();
  const plain = t as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  return {
    name: (id: string) => plain(`catalog.${id}.name`, { defaultValue: getModule(id)?.name ?? id }),
    description: (id: string) => plain(`catalog.${id}.description`, { defaultValue: getModule(id)?.description ?? "" }),
  };
}
