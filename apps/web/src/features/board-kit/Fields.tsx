import { useId, type ReactNode } from "react";
import styles from "./wizard.module.css";

// The wizard's form fields: a label, the control, an optional hint, and the problem the kit
// checks found in it (announced with the field through aria-describedby).

interface FieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
}

function Field({ label, hint, error, children }: FieldProps & { children: (id: string, describedBy?: string) => ReactNode }) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={styles.field} data-invalid={error ? true : undefined}>
      <label htmlFor={id}>{label}</label>
      {children(id, describedBy)}
      {hint ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TextField(
  props: FieldProps & { value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string },
) {
  return (
    <Field {...props}>
      {(id, describedBy) =>
        props.multiline ? (
          <textarea
            id={id}
            value={props.value}
            rows={props.multiline ? 4 : undefined}
            aria-describedby={describedBy}
            aria-invalid={props.error ? true : undefined}
            onChange={(e) => props.onChange(e.target.value)}
          />
        ) : (
          <input
            id={id}
            type="text"
            value={props.value}
            placeholder={props.placeholder}
            aria-describedby={describedBy}
            aria-invalid={props.error ? true : undefined}
            onChange={(e) => props.onChange(e.target.value)}
          />
        )
      }
    </Field>
  );
}

export function NumberField(props: FieldProps & { value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <Field {...props}>
      {(id, describedBy) => (
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={props.step ?? "any"}
          value={Number.isFinite(props.value) ? props.value : ""}
          aria-describedby={describedBy}
          aria-invalid={props.error ? true : undefined}
          onChange={(e) => props.onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
        />
      )}
    </Field>
  );
}

export function SelectField<T extends string>(
  props: FieldProps & { value: T; onChange: (v: T) => void; options: readonly { value: T; label: string }[] },
) {
  return (
    <Field {...props}>
      {(id, describedBy) => (
        <select
          id={id}
          value={props.value}
          aria-describedby={describedBy}
          aria-invalid={props.error ? true : undefined}
          onChange={(e) => {
            const next = props.options.find((o) => o.value === e.target.value);
            if (next) props.onChange(next.value);
          }}
        >
          {props.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function FileField(props: FieldProps & { accept: string; onFile: (file: File) => void; current?: string }) {
  return (
    <Field {...props}>
      {(id, describedBy) => (
        <>
          <input
            id={id}
            type="file"
            accept={props.accept}
            aria-describedby={describedBy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) props.onFile(file);
              e.target.value = "";
            }}
          />
          {props.current ? <code className={styles.current}>{props.current}</code> : null}
        </>
      )}
    </Field>
  );
}

export function CheckField(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className={styles.check}>
      <input id={id} type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <label htmlFor={id}>{props.label}</label>
    </div>
  );
}
