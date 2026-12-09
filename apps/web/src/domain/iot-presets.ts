import type { ProjectState } from "./integration";
import { type IotNode, newLink, VIRTUAL_BROKER } from "./iot";

// The ready-made IoT project of lab IOT-08 (Etapa 16.5/16.6), "Sensor network": two ESP32-S3
// sensor nodes publish protobuf telemetry over MQTT through the browser's broker to a Raspberry Pi
// gateway that stores it in SQLite, with the blocks each board runs in the real network.

/** The guide that starts it (features/integration/guides.ts). */
export const SENSOR_NETWORK_ID = "sensor-network";

const ESP = "esp32-s3-devkitc1";
const PI = "raspberry-pi-5";
const esp = ["firmlab-wifi", "firmlab-mqtt", "telemetry-proto", "bme688"];

/** The guide's project (boards, links, increments) with the network added. */
export function withSensorNetwork(base: ProjectState): ProjectState {
  const n1: IotNode = { id: "n1", board: ESP, role: "sensor", name: "nodo-1", blocks: esp };
  const n2: IotNode = { id: "n2", board: ESP, role: "sensor", name: "nodo-2", blocks: [...esp] };
  const gw: IotNode = { id: "gw", board: PI, role: "gateway", name: "gateway", blocks: ["mqtt-telemetry-sub", "telemetry-codec", "telemetry-store"] };
  const br: IotNode = { id: "br", board: VIRTUAL_BROKER, role: "broker", name: "broker", blocks: ["mosquitto-broker"] };
  return {
    ...base,
    iot: {
      nodes: [n1, n2, gw, br],
      links: [{ ...newLink("l1", n1, gw, "mqtt", br), intervalMs: 2000 }, { ...newLink("l2", n2, gw, "mqtt", br), intervalMs: 2000 }],
    },
  };
}
