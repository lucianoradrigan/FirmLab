import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { data, type LoaderFunctionArgs, useLoaderData } from "react-router";
import { chipContentQuery } from "@/content/queries";
import { pickLang } from "@/features/protocols/pick";
import { ProtocolPage } from "@/features/protocols/ProtocolPage";
import { ProtocolsPage } from "@/features/protocols/ProtocolsPage";
import { useLocale } from "@/i18n/use-locale";
import { PROTOCOLS } from "@/platform/protocol-registry";
import { useBoard } from "@/platform/use-board";
import type { RouteErrorReason } from "../route-errors";

// Lazy route module: Labs › Protocols (#/lessons/protocols) and one protocol's card
// (#/lessons/protocols/:protocolId). The loader checks the id. Whether the chip of the board in
// use has the atlas block the card links to (the Uno has no Wi-Fi) is read here, from the board
// on screen: a link's ?board= becomes the active board only after the navigation, so a loader
// would still see the previous one.

export function protocolLoader({ params }: LoaderFunctionArgs) {
  const protocol = PROTOCOLS.get(params.protocolId ?? "");
  if (!protocol) throw data({ reason: "noPage" } satisfies RouteErrorReason, { status: 404 });
  return { id: protocol.id };
}

export function IndexComponent() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.protocols")}</title>
      <ProtocolsPage />
    </>
  );
}

export function PageComponent() {
  const { t, i18n } = useTranslation();
  const { id } = useLoaderData<typeof protocolLoader>();
  const board = useBoard();
  const locale = useLocale();
  const protocol = PROTOCOLS.get(id);
  const chip = useQuery({ ...chipContentQuery(locale, board.mcu), enabled: Boolean(protocol?.chipBlock) });
  if (!protocol) return null;
  const chipHasBlock = Boolean(chip.data?.blocks.some((b) => b.id === protocol.chipBlock));
  return (
    <>
      <title>{t("titles.protocol", { name: protocol.name[pickLang(i18n.language)] })}</title>
      <ProtocolPage key={id} protocol={protocol} chipHasBlock={chipHasBlock} />
    </>
  );
}
