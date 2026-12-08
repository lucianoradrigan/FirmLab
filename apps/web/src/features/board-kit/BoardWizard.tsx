import { validateKit } from "@embedded-ia/pack-schema/kit";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { listBoards, useCanEditBoards } from "@/platform/board-store";
import { MCUS } from "@/platform/mcu-registry";
import { Button, ButtonRow } from "@/ui/Button";
import { addBoard, type SaveResult } from "./api";
import { emptyDraft, type KitBoard, type KitDraft, KitZipError, looseBoard, prune, unzipKit, withFile, zipDraft } from "./draft";
import { FileField } from "./Fields";
import { STEPS, type WizardStep } from "./issues";
import { measure } from "./measure";
import { StepBasics } from "./StepBasics";
import { StepDocuments } from "./StepDocuments";
import { StepFirmware } from "./StepFirmware";
import { StepOnboard } from "./StepOnboard";
import { StepPins } from "./StepPins";
import { StepReview } from "./StepReview";
import { StepVisuals } from "./StepVisuals";
import type { StepProps } from "./step-props";
import styles from "./wizard.module.css";

const FIRST_MCU = [...MCUS.keys()][0] ?? "esp32s3";

/** #/boards/new: a board kit, step by step, checked as it is written; saved to the API or downloaded. */
export function BoardWizard() {
  const { t } = useTranslation("kit");
  const navigate = useNavigate();
  const canEdit = useCanEditBoards();
  const [draft, setDraftState] = useState<KitDraft>(() => emptyDraft(FIRST_MCU));
  const [step, setStep] = useState<WizardStep>("basics");
  // Problems show at a step once the reader has left it (or imported a whole kit).
  const [shown, setShown] = useState<ReadonlySet<WizardStep>>(new Set());
  const [urls, setUrls] = useState<Readonly<Record<string, string>>>({});
  const [importError, setImportError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<Extract<SaveResult, { ok: false }> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const allUrls = useRef<string[]>([]);
  useEffect(() => () => allUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const urlFor = (blob: Blob) => {
    const u = URL.createObjectURL(blob);
    allUrls.current.push(u);
    return u;
  };

  const report = validateKit({
    board: draft.board,
    pinsCsv: draft.pinsCsv,
    files: draft.measured,
    mcus: MCUS,
    takenIds: new Set(listBoards().map((b) => b.id)),
  });
  const visible = report.issues.filter((i) => shown.has(i.step));

  const setDraft = (change: (d: KitDraft) => KitDraft) => {
    setRefusal(null);
    setDraftState((d) => prune(change(d)));
  };
  const setBoard = (change: (b: KitBoard) => KitBoard) => setDraft((d) => ({ ...d, board: change(d.board) }));
  const addFile = (path: string, file: Blob, place: (b: KitBoard) => KitBoard) => {
    const url = urlFor(file);
    void measure(path, file).then((m) => {
      setUrls((u) => ({ ...u, [path]: url }));
      setRefusal(null);
      setDraftState((d) => withFile(d, path, file, m, place(d.board)));
    });
  };

  const go = (next: WizardStep) => {
    setShown((s) => new Set([...s, step]));
    setStep(next);
    heading.current?.focus();
  };
  const index = STEPS.indexOf(step);

  const importKit = async (file: File) => {
    setImportError(null);
    try {
      const kit = unzipKit(new Uint8Array(await file.arrayBuffer()));
      const measured: Record<string, Awaited<ReturnType<typeof measure>>> = {};
      const fresh: Record<string, string> = {};
      for (const [path, blob] of Object.entries(kit.files)) {
        measured[path] = await measure(path, blob);
        fresh[path] = urlFor(blob);
      }
      setUrls(fresh);
      setRefusal(null);
      // Imported files stay even if board.json does not name them: the check says so (file-unused).
      setDraftState({ board: looseBoard(kit.board, FIRST_MCU), pinsCsv: kit.pinsCsv, files: kit.files, measured });
      setShown(new Set(STEPS));
    } catch (error) {
      setImportError(error instanceof KitZipError ? error.message : "not-zip");
    }
  };

  const download = async () => {
    const zip = await zipDraft(draft);
    const a = document.createElement("a");
    const href = URL.createObjectURL(new Blob([zip.slice()], { type: "application/zip" }));
    a.href = href;
    a.download = `${draft.board.id || "board-kit"}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const save = async () => {
    setSaving(true);
    const result = await addBoard(await zipDraft(draft));
    setSaving(false);
    if (result.ok) void navigate(`/boards/${result.id}`);
    else setRefusal(result);
  };

  const props: StepProps = { draft, setBoard, setDraft, issues: visible, pins: report.pins, urls, addFile };
  return (
    <div className={styles.wizard}>
      <nav aria-label={t("steps.label")}>
        <ol className={styles.steps}>
          {STEPS.map((s, i) => {
            const count = s === "review" ? 0 : visible.filter((x) => x.step === s).length;
            return (
              <li key={s}>
                <button type="button" className={styles.stepLink} aria-current={s === step ? "step" : undefined} onClick={() => go(s)}>
                  <span className={styles.stepNo}>{i + 1}</span> {t(`steps.${s}`)}
                  {count ? <span className={styles.count}>{t("steps.problems", { count })}</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <section className={styles.panel} aria-labelledby="kit-step-title">
        <h2 id="kit-step-title" ref={heading} tabIndex={-1}>
          {t(`steps.${step}`)}
        </h2>
        {step === "basics" ? (
          <>
            <FileField
              label={t("import.label")}
              hint={t("import.hint")}
              accept=".zip,application/zip"
              error={importError ? t(`import.errors.${importError}` as "import.errors.not-zip") : undefined}
              onFile={(f) => void importKit(f)}
            />
            <StepBasics {...props} />
          </>
        ) : null}
        {step === "pins" ? <StepPins {...props} /> : null}
        {step === "onboard" ? <StepOnboard {...props} /> : null}
        {step === "visuals" ? <StepVisuals {...props} /> : null}
        {step === "documents" ? <StepDocuments {...props} /> : null}
        {step === "firmware" ? <StepFirmware {...props} /> : null}
        {step === "review" ? (
          <StepReview
            name={draft.board.name}
            issues={report.issues}
            level={report.level}
            next={report.next}
            canSave={canEdit}
            saving={saving}
            refusal={refusal}
            goTo={go}
            onSave={() => void save()}
            onDownload={() => void download()}
          />
        ) : null}
        <ButtonRow className={styles.nav}>
          {index > 0 ? <Button onClick={() => go(STEPS[index - 1] ?? "basics")}>{t("nav.back")}</Button> : null}
          {index < STEPS.length - 1 ? <Button onClick={() => go(STEPS[index + 1] ?? "review")}>{t("nav.forward")}</Button> : null}
        </ButtonRow>
      </section>
    </div>
  );
}
