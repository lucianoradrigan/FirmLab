import { useTranslation } from "react-i18next";
import { BoardExplorer } from "@/features/home/board3d/BoardExplorer";
import { BoardContext } from "@/platform/use-board";
import { Button } from "@/ui/Button";
import { kitPath } from "./draft";
import { FileField, NumberField, TextField } from "./Fields";
import { issuesOf, issueText } from "./issues";
import { previewBoard } from "./preview";
import type { StepProps } from "./step-props";
import styles from "./wizard.module.css";

/** The PCB's size, its top-view picture (required), a bottom view and a 3D model (optional). */
export function StepVisuals({ draft, setBoard, issues, pins, urls, addFile }: StepProps) {
  const { t } = useTranslation("kit");
  const { at } = issuesOf(issues, "visuals");
  const err = (field: string) => {
    const issue = at(field);
    return issue ? issueText(t, issue) : undefined;
  };
  const b = draft.board;
  const top = b.images.top.file;
  const board = previewBoard(draft, pins, urls);
  return (
    <div className={styles.stack}>
      <div className={styles.row}>
        <NumberField label={t("visuals.width")} value={b.dimensions.width} error={err("dimensions.width")} onChange={(width) => setBoard((x) => ({ ...x, dimensions: { ...x.dimensions, width } }))} />
        <NumberField label={t("visuals.height")} value={b.dimensions.height} error={err("dimensions.height")} onChange={(height) => setBoard((x) => ({ ...x, dimensions: { ...x.dimensions, height } }))} />
      </div>
      <fieldset className={styles.group}>
        <legend>{t("visuals.top")}</legend>
        <FileField
          label={t("visuals.topFile")}
          hint={t("visuals.topHint")}
          accept=".png,.jpg,.jpeg,.svg"
          current={top}
          error={err("images.top")}
          onFile={(file) => addFile(kitPath("images", `top.${file.name.split(".").pop() ?? "png"}`), file, (x) => ({ ...x, images: { ...x.images, top: { ...x.images.top, file: kitPath("images", `top.${file.name.split(".").pop() ?? "png"}`) } } }))}
        />
        <TextField label={t("visuals.license")} value={b.images.top.license} onChange={(license) => setBoard((x) => ({ ...x, images: { ...x.images, top: { ...x.images.top, license } } }))} />
        {top && urls[top] ? <img className={styles.picture} src={urls[top]} alt={t("visuals.topAlt", { board: b.name })} /> : null}
      </fieldset>
      <fieldset className={styles.group}>
        <legend>{t("visuals.model")}</legend>
        <FileField
          label={t("visuals.modelFile")}
          hint={t("visuals.modelHint")}
          accept=".glb,.step,.stp,.wrl"
          current={b.model?.file}
          error={err("model")}
          onFile={(file) => {
            const path = kitPath("models", file.name);
            addFile(path, file, (x) => ({ ...x, model: { file: path, license: x.model?.license ?? x.license } }));
          }}
        />
        {b.model ? (
          <>
            <TextField label={t("visuals.license")} value={b.model.license} onChange={(license) => setBoard((x) => (x.model ? { ...x, model: { ...x.model, license } } : x))} />
            <Button
              onClick={() =>
                setBoard((x) => {
                  const { model: _, ...rest } = x;
                  return rest;
                })
              }
            >
              {t("remove")}
            </Button>
          </>
        ) : null}
        <p className={styles.hint}>{t("visuals.anchors")}</p>
      </fieldset>
      {board ? (
        <section className={styles.model} aria-label={t("visuals.preview")}>
          <BoardContext value={board}>
            <BoardExplorer key={`${board.id}-${"src" in board.model3d ? board.model3d.src : "drawn"}-${b.dimensions.width}x${b.dimensions.height}-${pins.length}`} lessons={[]} />
          </BoardContext>
        </section>
      ) : (
        <p className={styles.hint}>{t("visuals.noPreview")}</p>
      )}
    </div>
  );
}
