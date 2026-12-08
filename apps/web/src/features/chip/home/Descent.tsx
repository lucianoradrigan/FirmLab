import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { ChipBlock, Coverage } from "@/domain/chip";
import { useActiveBoard } from "@/platform/board-store";
import { RichText } from "@/ui/RichText";
import { ChipDescent } from "../scenes/ChipDescent";
import type { DescentSource } from "../scenes/descent-source";
import { PACKAGE_LAYERS } from "../scenes/package-descent";
import { FamilyLegend } from "../ui/FamilyLegend";
import { SourceLink } from "../ui/SourceLink";
import styles from "./home.module.css";

export const LAYERS = ["board", "module", "can", "package", "die"] as const;

/**
 * The scroll descent from the board to the die, with a caption card for each layer (the die's
 * carries the family key). The ESP32-S3 dives through its module; any other chip with a package
 * (Etapa 14.4) rises out of its own board, opens, and its package card is the chip pack's own,
 * cited text.
 */
export function Descent({
  chip,
  source,
  blocks,
  coverage,
}: {
  chip: string;
  /** Etapa 15.1: the active board's descent (descentSource). */
  source: DescentSource;
  blocks: readonly ChipBlock[];
  coverage: ReadonlyMap<string, Coverage>;
}) {
  const { t } = useTranslation("chip");
  const navigate = useNavigate();
  const board = useActiveBoard();
  const pkg = source.kind === "package" ? source.pkg : null;
  const die = blocks.map((b) => ({
    id: b.id,
    family: b.family,
    name: b.name,
    coverage: coverage.get(b.id) ?? "none",
  }));
  const cards: readonly { readonly id: string; readonly title: string; readonly text: string | null }[] = pkg
    ? PACKAGE_LAYERS.map((id) => ({
        id,
        title: t(`home.packageLayers.${id}.title`, { chip, board: board.name }),
        // The package's card is the chip pack's own, cited text.
        text:
          id === "package"
            ? null
            : id === "die"
              ? t("home.packageLayers.die.text", { chip, count: blocks.length })
              : t(`home.packageLayers.${id}.text`, { chip, board: board.name }),
      }))
    : LAYERS.map((id) => ({ id, title: t(`home.layers.${id}.title`), text: t(`home.layers.${id}.text`) }));
  return (
    <ChipDescent
      blocks={die}
      chip={chip}
      source={source}
      layerCaptions={cards.map((c) => c.title)}
      onBlockPick={(id) => void navigate(`/datasheet/blocks/${id}`, { viewTransition: true })}
    >
      {(layer) => {
        const card = cards[layer] ?? cards[0];
        if (!card) return null;
        const { id } = card;
        return (
          <article key={id} className={styles.layerCard}>
            <p className={styles.layerStep}>{t("home.layerStep", { n: layer + 1, count: cards.length })}</p>
            <h2>{card.title}</h2>
            {pkg && card.text === null ? (
              <>
                <p>
                  <RichText text={pkg.text} />
                </p>
                <SourceLink source={pkg.source} compact />
              </>
            ) : (
              <p>{card.text}</p>
            )}
            {id === "die" ? <FamilyLegend className={styles.layerLegend} /> : null}
          </article>
        );
      }}
    </ChipDescent>
  );
}
