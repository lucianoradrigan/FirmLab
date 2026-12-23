// The Raspberry Pi in the browser (Etapa 14.3): Pyodide in its own thread, behind the emulator
// protocol (pi/pi-engine.ts). Pyodide's files are served by the site itself (vite: the
// pyodide plugin), never from a CDN, and load only when a Pi program first runs.
import type { PyodideAPI } from "pyodide";
import firmlabPi from "./python/firmlab_pi.py?raw";
import paho from "./python/paho/__init__.py?raw";
import pahoClient from "./python/paho/mqtt/client.py?raw";
import pahoMqtt from "./python/paho/mqtt/__init__.py?raw";
import serial from "./python/serial.py?raw";
import smbus2 from "./python/smbus2.py?raw";
import spidev from "./python/spidev.py?raw";
import { servePi } from "./pi-engine";

interface PyodideModule {
  loadPyodide(options: { indexURL: string }): Promise<PyodideAPI>;
}

const fetched = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`download failed (${response.status}): ${url}`);
  return response;
};

servePi(self, {
  async loadRuntime(index) {
    const module = (await import(/* @vite-ignore */ `${index}pyodide.mjs`)) as PyodideModule;
    return module.loadPyodide({ indexURL: index });
  },
  fetchBytes: async (url) => (await fetched(url)).arrayBuffer(),
  fetchText: async (url) => (await fetched(url)).text(),
  python: {
    "firmlab_pi.py": firmlabPi,
    "smbus2.py": smbus2,
    "serial.py": serial,
    "spidev.py": spidev,
    "paho/__init__.py": paho,
    "paho/mqtt/__init__.py": pahoMqtt,
    "paho/mqtt/client.py": pahoClient,
  },
  now: () => performance.now(),
});
