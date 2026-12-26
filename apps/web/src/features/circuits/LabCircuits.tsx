import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { minimalCircuit, NODE_SENSORS, RECOMMENDED } from "@/domain/circuit/minimal";
import { loadCircuit } from "@/platform/circuit-registry";
import { MODULES } from "@/platform/module-registry";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import styles from "./Circuits.module.css";
import { CircuitSheet } from "./CircuitSheet";

const load = (id: string) => {
  if (id !== "minimal" && id !== "node") return loadCircuit(id);
  return Promise.resolve(minimalCircuit(RECOMMENDED, id === "node" ? NODE_SENSORS.flatMap((m) => MODULES.get(m) ?? []) : []));
};

/** A lab's schematics, one at a time: drawn, with the KiCad file and the parts list. */
export function LabCircuits({ ids }: { readonly ids: readonly string[] }) {
  const { t, i18n } = useTranslation("circuits");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const [which, setWhich] = useState(ids[0] ?? "");
  const query = useQuery({ queryKey: ["lab-circuits", ...ids], queryFn: () => Promise.all(ids.map(load)), staleTime: Number.POSITIVE_INFINITY });
  const circuits = query.data;
  const shown = circuits?.[ids.indexOf(which)];
  if (!circuits || !shown) return null;
  return (
    <div className={styles.lab}>
      <h3>{t("sheet.lab")}</h3>
      {ids.length > 1 ? <ChoiceGroup label={t("minimal.sheet.which")} choices={ids.map((id, i) => ({ key: id, label: circuits[i]?.title[lang] ?? id }))} value={which} onChange={setWhich} /> : null}
      <CircuitSheet key={which} circuit={shown} />
      <ul className={styles.groups}>
        {shown.groups.map((g) =>
          g.note ? (
            <li key={g.id}>
              <strong>{g.title[lang]}.</strong> {g.note[lang]} {g.source ? <small>{g.source}</small> : null}
            </li>
          ) : null,
        )}
      </ul>
      <p className={styles.reviewed}>{t("minimal.review")}</p>
    </div>
  );
}
