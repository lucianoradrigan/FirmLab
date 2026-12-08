import type { KitIssue, KitLevel, KitStep } from "@embedded-ia/pack-schema/kit";
import { useTranslation } from "react-i18next";
import { Button, ButtonRow } from "@/ui/Button";
import type { ServerIssue } from "./api";
import { issueText, type WizardStep } from "./issues";
import styles from "./wizard.module.css";

interface ReviewProps {
  readonly name: string;
  readonly issues: readonly KitIssue[];
  readonly level: KitLevel | null;
  readonly next: readonly string[];
  readonly canSave: boolean;
  readonly saving: boolean;
  readonly refusal: { readonly reason: string; readonly issues: readonly ServerIssue[] } | null;
  readonly goTo: (step: WizardStep) => void;
  readonly onSave: () => void;
  readonly onDownload: () => void;
}

/** The kit's problems by step (each a way back to it), the level it reaches, Save or Download. */
export function StepReview(props: ReviewProps) {
  const { t } = useTranslation("kit");
  const { t: tc } = useTranslation();
  const byStep = new Map<KitStep, KitIssue[]>();
  for (const issue of props.issues) byStep.set(issue.step, [...(byStep.get(issue.step) ?? []), issue]);
  const server = props.refusal?.issues ?? [];
  return (
    <div className={styles.stack}>
      {props.issues.length ? (
        <section className={styles.group} aria-labelledby="kit-review-problems">
          <h3 id="kit-review-problems">{t("review.problems", { count: props.issues.length })}</h3>
          {[...byStep].map(([step, list]) => (
            <div key={step}>
              <Button onClick={() => props.goTo(step)}>{t("review.fix", { step: t(`steps.${step}`) })}</Button>
              <ul className={styles.issues}>
                {list.map((issue, i) => (
                  <li key={i}>{issueText(t, issue)}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : (
        <section className={styles.group} aria-labelledby="kit-review-level">
          <h3 id="kit-review-level">{t("review.ready", { name: props.name })}</h3>
          {props.level ? (
            <p>
              <span className={styles.badge}>{tc(`gallery.level.${props.level}`)}</span> {tc(`gallery.levelHint.${props.level}`)}
            </p>
          ) : null}
          {props.next.length ? (
            <>
              <p>{t("review.nextIntro")}</p>
              <ul>
                {props.next.map((code) => (
                  // dynamic key: the codes come from levelOf in pack-schema.
                  <li key={code}>{t(`needs.${code}` as "needs.console")}</li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      )}
      {props.refusal ? (
        <div className={styles.group} role="alert">
          {/* dynamic key: the API's refusal reasons (store.KitError) */}
          <p className={styles.error}>{t(`refused.${props.refusal.reason}` as "refused.failed", { defaultValue: t("refused.failed") })}</p>
          {server.length ? (
            <ul className={styles.issues}>
              {server.map((issue, i) => (
                <li key={i}>{issueText(t, issue)}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <ButtonRow>
        {props.canSave ? (
          <Button onClick={props.onSave} disabled={props.issues.length > 0 || props.saving}>
            {props.saving ? t("review.saving") : t("review.save")}
          </Button>
        ) : null}
        <Button onClick={props.onDownload}>{t("review.download")}</Button>
      </ButtonRow>
      <p className={styles.hint}>{props.canSave ? t("review.saveHint") : t("review.readOnly")}</p>
    </div>
  );
}
