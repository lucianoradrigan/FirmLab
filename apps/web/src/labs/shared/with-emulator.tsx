import { type ComponentType, useState } from "react";
import { LazyEmulatorPanel, type RunMode, RunModeSwitch } from "@/features/emulator/RunMode";
import type { WidgetProps } from "@/widgets/types";

const BOARD = "esp32-s3-devkitc1";

/**
 * Etapa 27.4: a preview of an esp-labs lab (the display, the RFID track) with the run-mode switch.
 * "Simulated" is the preview as it was; "Emulated" compiles the lab and runs it in QEMU, where the
 * ST7789 draws on a canvas and the RC522 reads the virtual cards (features/emulator/SpiParts).
 * Only a lesson preview gets the switch: a panel inside the lesson keeps the simulation.
 */
export function withEmulator(Preview: ComponentType<WidgetProps>, lab: (lessonId: string) => string): ComponentType<WidgetProps> {
  function Run(props: WidgetProps) {
    const [mode, setMode] = useState<RunMode>("simulated");
    if (props.panel) return <Preview {...props} />;
    return (
      <div>
        <RunModeSwitch board={BOARD} value={mode} onChange={setMode} />
        {mode === "simulated" ? <Preview {...props} /> : <LazyEmulatorPanel board={BOARD} lab={lab(props.lesson.id)} />}
      </div>
    );
  }
  Run.displayName = `withEmulator(${Preview.displayName ?? Preview.name})`;
  return Run;
}

/** The esp-labs lab of an RFID lesson: R3 → rfid-lab-r3. */
export const rfidLab = (lessonId: string) => `rfid-lab-${lessonId.toLowerCase()}`;
