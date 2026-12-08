import { useTranslation } from "react-i18next";
import { PcbCrumbs } from "./PcbCrumbs";
import { TutorialLibrary } from "./TutorialLibrary";
import styles from "./pcb-home.module.css";

/** #/pcb/tutorials (Etapa 15.2): the tutorial library on its own page, under «PCB design › Tutorials». */
export function TutorialsPage() {
  const { t } = useTranslation("pcb");
  return (
    <div className={styles.page}>
      <PcbCrumbs trail={[{ label: t("library.crumb") }]} />
      <TutorialLibrary />
    </div>
  );
}
