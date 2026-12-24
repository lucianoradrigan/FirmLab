import { useState } from "react";
import { NETWORK_LABS } from "@/content/project-labs";
import type { IotState } from "@/domain/iot";
import { scenarioNetwork } from "@/domain/iot-scenarios";
import { IotSimulation } from "@/features/integration/iot/IotSimulation";
import { RadioMap } from "@/features/integration/iot/RadioMap";
import type { WidgetProps } from "@/widgets/types";
import styles from "./previews.module.css";

/** Línea T, T6: a radio lab (IOT-10, IOT-11): its network, its map and its frames. */
export function RadioPreview({ lesson }: WidgetProps) {
  const [iot, setIot] = useState<IotState>(NETWORK_LABS[lesson.id] ?? scenarioNetwork.line);
  return (
    <div className={styles.preview}>
      <RadioMap iot={iot} onChange={setIot} />
      <IotSimulation iot={iot} live={false} />
    </div>
  );
}
