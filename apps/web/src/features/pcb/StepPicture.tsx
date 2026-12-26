import type { StepViews, TutorialStep } from "@firmlab/pack-schema/tutorial-steps";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/use-locale";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { Icon } from "@/ui/Icon";
import { viewUrl } from "./visual-tutorials";
import styles from "./visual.module.css";

type Shown = StepViews["after"];
type Size = "wide" | "phone";
type Mark = readonly [number, number, number, number];

/** Where a mark's number goes, so it does not cover what the mark frames: beside it, or above when there is no room. */
export const numberSide = ([x, , w]: Mark): "start" | "end" | "above" => (x > 0.05 ? "start" : x + w < 0.94 ? "end" : "above");

const percent = (v: number) => `${v * 100}%`;

/** One size of a picture with its numbered marks. The other size is hidden by CSS, and not fetched. */
function Stage({ id, shown, size, only, alt, marks, dashed }: {
  id: string;
  shown: Shown;
  size: Size;
  /** The picture has one size for every screen. */
  only: boolean;
  alt: string;
  marks: readonly (Mark | null)[];
  dashed: boolean;
}) {
  const image = shown[size] ?? shown.wide;
  return (
    <div className={styles.stage} data-size={only ? "any" : size} dir="ltr" style={{ maxInlineSize: image.w }}>
      <img src={viewUrl(id, image.src)} width={image.w} height={image.h} alt={alt} loading="lazy" decoding="async" />
      {marks.map((m, i) =>
        m ? (
          <span
            key={i}
            className={styles.mark}
            data-dashed={dashed || undefined}
            data-number={numberSide(m)}
            style={{ insetInlineStart: percent(m[0]), insetBlockStart: percent(m[1]), inlineSize: percent(m[2]), blockSize: percent(m[3]) }}
            aria-hidden="true"
          >
            <b>{i + 1}</b>
          </span>
        ) : null,
      )}
    </div>
  );
}

/** A step's picture: how it was and how it is left, with what changed framed, numbered and explained. */
export function StepPicture({ id, picture, views }: { id: string; picture: TutorialStep["picture"]; views: StepViews }) {
  const { t } = useTranslation("pcb");
  const locale = useLocale();
  const lang = locale === "es" ? "es" : "en";
  const [moment, setMoment] = useState<"before" | "after">("after");
  const before = moment === "before" ? views.before : undefined;
  const shown = before ?? views.after;
  const alt = before ? t("visual.altBefore", { what: picture.alt[lang] }) : picture.alt[lang];
  const phone = shown.phone !== undefined;
  const outside = views.phoneMarks ?? [];
  return (
    <figure className={styles.picture}>
      {views.before ? (
        <ChoiceGroup
          label={t("visual.moment")}
          choices={[
            { key: "before", label: t("visual.before") },
            { key: "after", label: t("visual.after") },
          ]}
          value={moment}
          onChange={setMoment}
        />
      ) : null}
      <Stage id={id} shown={shown} size="wide" only={!phone} alt={alt} marks={views.marks} dashed={before !== undefined} />
      {phone ? (
        <Stage id={id} shown={shown} size="phone" only={false} alt={alt} marks={views.phoneMarks ?? []} dashed={before !== undefined} />
      ) : null}
      <figcaption>
        {/* The notes say how the step is left: over the picture of before, they would contradict it. */}
        {before ? <p className={styles.willBe}>{t("visual.willBe")}</p> : null}
        <ol className={styles.markList}>
          {picture.marks.map((m, i) => (
            <li key={i}>
              {m.text[lang]}
              {phone && outside[i] === null ? <span className={styles.phoneOnly}> {t("visual.inWhole")}</span> : null}
            </li>
          ))}
        </ol>
        <a className={styles.whole} href={viewUrl(id, shown.wide.src)} target="_blank" rel="noreferrer">
          <Icon name="expand" size={14} /> {t("visual.whole")}
        </a>
      </figcaption>
    </figure>
  );
}
