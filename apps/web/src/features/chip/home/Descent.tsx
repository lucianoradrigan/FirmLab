import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { ChipBlock, ChipPackage, Coverage, HeadlineNumber } from "@/domain/chip";
import { useActiveBoard } from "@/platform/board-store";
import { RichText } from "@/ui/RichText";
import { ChipDescent } from "../scenes/ChipDescent";
import type { DescentSource } from "../scenes/descent-source";
import { layerSpecs } from "../scenes/descent-specs";
import { PACKAGE_LAYERS } from "../scenes/package-descent";
import { SourceLink } from "../ui/SourceLink";
import styles from "./home.module.css";
import { LayerSpecs } from "./LayerSpecs";

export const LAYERS = ["board", "module", "can", "package", "die"] as const;

/**
 * The descent from the board to the die, with a caption card for each layer and, beside it, what
 * the chip brings at that layer (Etapa 15.6: numbers, package, blocks by family, which also key
 * the die's colours). The ESP32-S3 dives through its module; any other chip with a package
 * (Etapa 14.4) rises out of its own board, opens, and its package card is the chip pack's own,
 * cited text.
 */
export function Descent({
  chip,
  source,
  blocks,
  coverage,
  headline,
  pkgFacts,
}: {
  chip: string;
  /** Etapa 15.1: the active board's descent (descentSource). */
  source: DescentSource;
  blocks: readonly ChipBlock[];
  coverage: ReadonlyMap<string, Coverage>;
  /** Etapa 15.6: the chip's headline numbers and package, for each layer's specs. */
  headline: readonly HeadlineNumber[];
  pkgFacts?: ChipPackage;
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
            <LayerSpecs layer={id} specs={layerSpecs(id, { headline, package: pkgFacts, blocks })} />
          </article>
        );
      }}
    </ChipDescent>
  );
}
