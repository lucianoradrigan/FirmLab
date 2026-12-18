import type { Nivel } from "@firmlab/pack-schema/nivel";
import type { Increment, Link, Part, ProjectState } from "@/domain/integration";

// The guided integration labs: each step is one increment of the project it starts, with its
// text in the "integration" catalogue (guides.<id>.steps.<n>) and, here, the code for each board
// it touches. Code is the same in every language (comments in English, like the labs).

export interface GuideCode {
  /** The board the code runs on. */
  readonly board: string;
  /** What it is, for the code block's label: "Arduino (ESP32-S3)", "Python 3", "STM32 HAL (C)"… */
  readonly lang: string;
  readonly file: string;
  readonly code: string;
}

export interface Guide {
  readonly id: string;
  /** Etapa 24.1: the section that offers it (absent: Universidad). */
  readonly nivel?: Nivel;
  readonly boards: readonly string[];
  readonly links: readonly Link[];
  /** Etapa 26.5: the parts its assembly wires (the schematic and parts list show them). */
  readonly parts?: readonly Part[];
  readonly steps: readonly { readonly code: readonly GuideCode[] }[];
}

const MQTT_STEPS: Guide["steps"] = [
  {
    code: [
      {
        board: "raspberry-pi-5",
        lang: "shell",
        file: "broker.sh",
        code: `sudo apt update && sudo apt install -y mosquitto mosquitto-clients
# A broker for the lab network only: listen on every interface, no login.
echo -e "listener 1883\\nallow_anonymous true" | sudo tee /etc/mosquitto/conf.d/lab.conf
sudo systemctl restart mosquitto
hostname -I                         # the Pi's address: the ESP32 connects to it
mosquitto_sub -h localhost -t 'lab/#' -v &
mosquitto_pub -h localhost -t lab/test -m hello   # prints: lab/test hello`,
      },
    ],
  },
  {
    code: [
      {
        board: "esp32-s3-devkitc1",
        lang: "Arduino (ESP32-S3)",
        file: "hello_mqtt.ino",
        code: `#include <WiFi.h>
#include <PubSubClient.h>   // Library Manager: "PubSubClient" by Nick O'Leary

const char* WIFI_SSID = "lab-network";
const char* WIFI_PASS = "lab-password";
const char* BROKER    = "192.168.1.50";   // hostname -I on the Pi

WiFiClient net;
PubSubClient mqtt(net);

void connect() {
  while (!mqtt.connected()) {
    if (mqtt.connect("esp32-s3")) mqtt.publish("lab/esp32/status", "online");
    else delay(1000);
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(250);
  Serial.println(WiFi.localIP());
  mqtt.setServer(BROKER, 1883);
}

void loop() {
  connect();
  mqtt.loop();
}`,
      },
    ],
  },
  {
    code: [
      {
        board: "esp32-s3-devkitc1",
        lang: "Arduino (ESP32-S3)",
        file: "telemetry.ino (loop)",
        code: `unsigned long last = 0;

void loop() {
  connect();
  mqtt.loop();
  if (millis() - last >= 2000) {
    last = millis();
    char json[64];
    // The chip's own temperature sensor: no wiring needed.
    snprintf(json, sizeof json, "{\\"t_ms\\":%lu,\\"temp_c\\":%.1f}", last, temperatureRead());
    mqtt.publish("lab/esp32/telemetry", json);
  }
}`,
      },
    ],
  },
  {
    code: [
      {
        board: "raspberry-pi-5",
        lang: "Python 3",
        file: "logger.py",
        code: `# sudo apt install -y python3-paho-mqtt
import csv, json, time
import paho.mqtt.client as mqtt

out = csv.writer(open("telemetry.csv", "a", newline=""))

def on_message(client, userdata, msg):
    data = json.loads(msg.payload)
    out.writerow([time.time(), data["t_ms"], data["temp_c"]])
    print(msg.topic, data)

try:
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)   # paho-mqtt 2.x
except AttributeError:
    client = mqtt.Client()                                  # paho-mqtt 1.x (Bookworm)
client.on_message = on_message
client.connect("localhost", 1883)
client.subscribe("lab/esp32/telemetry")
client.loop_forever()`,
      },
    ],
  },
  {
    code: [
      {
        board: "esp32-s3-devkitc1",
        lang: "Arduino (ESP32-S3)",
        file: "commands.ino (additions)",
        code: `// The DevKitC-1 v1.0's RGB LED is on GPIO48 (v1.1: GPIO38).
const int RGB = 48;

void onCommand(char* topic, byte* payload, unsigned int len) {
  bool on = len >= 2 && payload[0] == 'o' && payload[1] == 'n';
  neopixelWrite(RGB, 0, on ? 40 : 0, 0);           // green or off (core 3.x: rgbLedWrite)
  mqtt.publish("lab/esp32/led", on ? "on" : "off");  // report back
}

// in setup(), after setServer():
//   mqtt.setCallback(onCommand);
// in connect(), after a successful connect():
//   mqtt.subscribe("lab/esp32/cmd");`,
      },
      {
        board: "raspberry-pi-5",
        lang: "shell",
        file: "command.sh",
        code: `mosquitto_pub -h localhost -t lab/esp32/cmd -m on
mosquitto_sub -h localhost -t lab/esp32/led -C 1    # prints: on
mosquitto_pub -h localhost -t lab/esp32/cmd -m off`,
      },
    ],
  },
];

const UART_STEPS: Guide["steps"] = [
  {
    code: [
      {
        board: "nucleo-g474re",
        lang: "STM32 HAL (C)",
        file: "main.c (USER CODE)",
        code: `/* CubeMX/CubeIDE default for the NUCLEO-G474RE: LPUART1 (PA2/PA3) at 115200 8N1 goes
 * to the ST-LINK's virtual COM port, so one USB cable to the Pi carries it. */
#include <stdio.h>
#include <string.h>

/* USER CODE BEGIN WHILE */
char line[48];
while (1) {
  int n = snprintf(line, sizeof line, "HB %lu\\r\\n", HAL_GetTick());
  HAL_UART_Transmit(&hlpuart1, (uint8_t *)line, n, 100);
  HAL_Delay(1000);
  /* USER CODE END WHILE */
}`,
      },
      {
        board: "raspberry-pi-5",
        lang: "shell",
        file: "listen.sh",
        code: `sudo apt install -y python3-serial
ls /dev/ttyACM*                       # the NUCLEO's ST-LINK: usually /dev/ttyACM0
python3 -m serial.tools.miniterm /dev/ttyACM0 115200    # HB 1000, HB 2000… (Ctrl+] quits)`,
      },
    ],
  },
  {
    code: [
      {
        board: "nucleo-g474re",
        lang: "STM32 HAL (C)",
        file: "main.c (USER CODE)",
        code: `/* ADC1 channel 1 on PA0 (Arduino A0), 12 bits: a potentiometer between 3V3 and GND. */
while (1) {
  HAL_ADC_Start(&hadc1);
  HAL_ADC_PollForConversion(&hadc1, 10);
  uint32_t raw = HAL_ADC_GetValue(&hadc1);
  int n = snprintf(line, sizeof line, "HB %lu ADC %lu\\r\\n", HAL_GetTick(), raw);
  HAL_UART_Transmit(&hlpuart1, (uint8_t *)line, n, 100);
  HAL_Delay(200);
}`,
      },
    ],
  },
  {
    code: [
      {
        board: "raspberry-pi-5",
        lang: "Python 3",
        file: "supervisor.py",
        code: `import csv, time
import serial

port = serial.Serial("/dev/ttyACM0", 115200, timeout=1)
out = csv.writer(open("adc.csv", "a", newline=""))
window = []

while True:
    line = port.readline().decode(errors="replace").split()
    if len(line) == 4 and line[0] == "HB" and line[2] == "ADC":
        raw = int(line[3])
        volts = raw * 3.3 / 4095
        window = (window + [volts])[-10:]
        out.writerow([time.time(), line[1], raw, round(volts, 3)])
        print(f"{volts:.3f} V   mean of 10: {sum(window) / len(window):.3f} V")`,
      },
    ],
  },
  {
    code: [
      {
        board: "nucleo-g474re",
        lang: "STM32 HAL (C)",
        file: "main.c (USER CODE)",
        code: `/* Commands from the Pi, one per line: "LED 1" or "LED 0" drives LD2 (PA5). */
static uint8_t rx;
static char cmd[16];
static uint8_t len;

void HAL_UART_RxCpltCallback(UART_HandleTypeDef *huart) {
  if (huart == &hlpuart1) {
    if (rx == '\\n' || len == sizeof cmd - 1) {
      cmd[len] = 0;
      if (strncmp(cmd, "LED ", 4) == 0)
        HAL_GPIO_WritePin(LD2_GPIO_Port, LD2_Pin, cmd[4] == '1' ? GPIO_PIN_SET : GPIO_PIN_RESET);
      len = 0;
    } else if (rx != '\\r') {
      cmd[len++] = (char)rx;
    }
    HAL_UART_Receive_IT(&hlpuart1, &rx, 1);
  }
}

/* before the while loop: */
HAL_UART_Receive_IT(&hlpuart1, &rx, 1);`,
      },
      {
        board: "raspberry-pi-5",
        lang: "Python 3",
        file: "supervisor.py (additions)",
        code: `def led(on: bool) -> None:
    port.write(b"LED 1\\n" if on else b"LED 0\\n")

# in the loop: light LD2 when the voltage passes half scale
led(volts > 1.65)`,
      },
    ],
  },
  {
    code: [
      {
        board: "raspberry-pi-5",
        lang: "Python 3",
        file: "supervisor.py (watchdog)",
        code: `last_hb = time.monotonic()
alarm = False

while True:
    line = port.readline().decode(errors="replace").split()
    now = time.monotonic()
    if line[:1] == ["HB"]:
        last_hb = now
        if alarm:
            print("NUCLEO back")
            alarm = False
    elif now - last_hb > 3 and not alarm:
        alarm = True
        print("ALARM: no heartbeat for 3 s")   # press the NUCLEO's black RESET button to test`,
      },
    ],
  },
];

// Etapa 16.5: lab IOT-08, the sensor network. Its project comes with the IoT network
// (domain/iot-presets.ts); the code is the block library's (packs/blocks), run as it is.
const SENSOR_NETWORK_STEPS: Guide["steps"] = [
  { code: [] },
  {
    code: [
      {
        board: "raspberry-pi-5",
        lang: "shell",
        file: "broker.sh",
        code: `# The mosquitto-broker block: Mosquitto 2.0.20 in Docker, listening on 1883.
docker compose -f packs/blocks/mosquitto-broker/compose.yaml up -d
mosquitto_sub -h localhost -t 'firmlab/#' -v`,
      },
      {
        board: "raspberry-pi-5",
        lang: "Python 3",
        file: "gateway.py",
        code: `# Blocks mqtt-telemetry-sub, telemetry-codec and telemetry-store, side by side.
# pip install paho-mqtt==2.1.0
import time
from telemetry_store import TelemetryStore
from telemetry_subscriber import connect

store = TelemetryStore("telemetria.db")
sub = connect("localhost", store=store)
while True:
    time.sleep(10)
    print(store.losses())`,
      },
    ],
  },
  {
    code: [
      {
        board: "esp32-s3-devkitc1",
        lang: "shell",
        file: "nodes.sh",
        code: `# Each node: its own name in example/net_config.h (nodo-1, nodo-2) and the Pi's address.
make blocks-build BLOCKS=firmlab-mqtt
pio run -d .cache/blocks-build/firmlab-mqtt -t upload -t monitor`,
      },
    ],
  },
];

// Etapa 23.5: lab IOT-09, two boards without a router. Its project comes with the ESP-NOW link
// (domain/iot-presets.ts); the code is the firmlab-espnow block's example and ESPA-06.
const ESPNOW_STEPS: Guide["steps"] = [
  { code: [] },
  { code: [] },
  { code: [] },
  {
    code: [
      {
        board: "esp32-s3-devkitc1",
        lang: "shell",
        file: "espnow.sh",
        code: `# ESP-IDF: the firmlab-espnow block's example, once per board (NODE_ID 1 and 2).
make blocks-build BLOCKS=firmlab-espnow
pio run -d .cache/blocks-build/firmlab-espnow -t upload -t monitor
# Arduino-ESP32: lab ESPA-06, the same frames with WiFi.h and esp_now.h.
make variants   # or: tools/variants/build.sh esp32-arduino ESPA-06`,
      },
    ],
  },
];

export const GUIDES: readonly Guide[] = [
  {
    id: "mqtt-gateway",
    boards: ["esp32-s3-devkitc1", "raspberry-pi-5"],
    links: [{ from: "esp32-s3-devkitc1", to: "raspberry-pi-5", bus: "wifi-mqtt" }],
    steps: MQTT_STEPS,
  },
  {
    id: "uart-supervisor",
    boards: ["nucleo-g474re", "raspberry-pi-5"],
    links: [{ from: "nucleo-g474re", to: "raspberry-pi-5", bus: "usb-serial" }],
    steps: UART_STEPS,
  },
  {
    id: "sensor-network",
    boards: ["esp32-s3-devkitc1", "raspberry-pi-5"],
    links: [{ from: "esp32-s3-devkitc1", to: "raspberry-pi-5", bus: "wifi-mqtt" }],
    parts: [{ id: "p1", module: "bme688", board: "esp32-s3-devkitc1", pins: { SDA: "8", SCL: "9" }, address: 0x77 }],
    steps: SENSOR_NETWORK_STEPS,
  },
  {
    id: "espnow-pair",
    boards: ["im-v2", "esp32-s3-devkitc1"],
    links: [{ from: "im-v2", to: "esp32-s3-devkitc1", bus: "espnow" }],
    steps: ESPNOW_STEPS,
  },
];

export const guideById = (id: string | undefined): Guide | undefined => GUIDES.find((g) => g.id === id);

/** The project a guide starts: its boards and links, one increment per step, titled from `title`. */
export function guideState(guide: Guide, title: (step: number) => string): ProjectState {
  const increments: Increment[] = guide.steps.map((_, step) => ({
    id: `${guide.id}-${step + 1}`,
    title: title(step),
    notes: "",
    status: "todo",
    step,
  }));
  return {
    boards: [...guide.boards],
    links: guide.links.map((l) => ({ ...l })),
    increments,
    ...(guide.parts ? { parts: guide.parts.map((p) => ({ ...p, pins: { ...p.pins } })) } : {}),
  };
}
