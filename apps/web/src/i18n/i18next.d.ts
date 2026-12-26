// Types the interface catalogues from their English source, so t("key") is checked: a typo or
// a removed key fails the build. Other languages must have the same keys (catalogues.test.ts).
import "i18next";
import type common from "@/locales/en/common.json";
import type home from "@/locales/en/home.json";
import type lesson from "@/locales/en/lesson.json";
import type code from "@/locales/en/code.json";
import type settings from "@/locales/en/settings.json";
import type parts from "@/locales/en/parts.json";
import type labsShared from "@/locales/en/labs-shared.json";
import type labsIntro from "@/locales/en/labs-intro.json";
import type labsDisplay from "@/locales/en/labs-display.json";
import type labsWifi from "@/locales/en/labs-wifi.json";
import type labsRfid from "@/locales/en/labs-rfid.json";
import type labsBle from "@/locales/en/labs-ble.json";
import type labsSound from "@/locales/en/labs-sound.json";
import type labsStm32 from "@/locales/en/labs-stm32.json";
import type emulator from "@/locales/en/emulator.json";
import type sensors from "@/locales/en/sensors.json";
import type chip from "@/locales/en/chip.json";
import type theory from "@/locales/en/theory.json";
import type pcb from "@/locales/en/pcb.json";
import type assistant from "@/locales/en/assistant.json";
import type kit from "@/locales/en/kit.json";
import type partKit from "@/locales/en/part-kit.json";
import type integration from "@/locales/en/integration.json";
import type colegio from "@/locales/en/colegio.json";
import type docentes from "@/locales/en/docentes.json";
import type bench from "@/locales/en/bench.json";
import type circuits from "@/locales/en/circuits.json";
import type ownChip from "@/locales/en/own-chip.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    returnNull: false;
    resources: {
      common: typeof common;
      home: typeof home;
      lesson: typeof lesson;
      code: typeof code;
      settings: typeof settings;
      parts: typeof parts;
      "labs-shared": typeof labsShared;
      "labs-intro": typeof labsIntro;
      "labs-display": typeof labsDisplay;
      "labs-wifi": typeof labsWifi;
      "labs-rfid": typeof labsRfid;
      "labs-ble": typeof labsBle;
      "labs-sound": typeof labsSound;
      "labs-stm32": typeof labsStm32;
      emulator: typeof emulator;
      sensors: typeof sensors;
      chip: typeof chip;
      theory: typeof theory;
      pcb: typeof pcb;
      assistant: typeof assistant;
      kit: typeof kit;
      "part-kit": typeof partKit;
      integration: typeof integration;
      colegio: typeof colegio;
      docentes: typeof docentes;
      bench: typeof bench;
      circuits: typeof circuits;
      "own-chip": typeof ownChip;
    };
  }
}
