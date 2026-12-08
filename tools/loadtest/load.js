// Load test (Etapa 12.6): how many students a server size serves, per feature, measured.
// Run by tools/loadtest/run.sh against a stack started with a preset (infra/presets/<size>.yaml):
//   k6 run -e BASE=http://127.0.0.1:5180 -e FEATURE=browse|compile|emulate|tutor -e VUS=N load.js
// Each virtual user is one student doing that feature in a loop, with a realistic pause. The
// thresholds are what a student would accept; run.sh raises VUS until one fails.
import http from "k6/http";
import ws from "k6/ws";
import { check, sleep } from "k6";
import { Trend, Rate } from "k6/metrics";

// The guide and both services behind one address (the launcher, or the server's proxy), or each
// service at its own port (RUNNER, API) when the stack runs without a proxy.
const BASE = __ENV.BASE || "http://127.0.0.1:5180";
const RUNNER = __ENV.RUNNER || BASE;
const API = __ENV.API || BASE;
const FEATURE = __ENV.FEATURE || "browse";
const VUS = Number(__ENV.VUS || 1);
const DURATION = __ENV.DURATION || "3m";

const compileTime = new Trend("compile_seconds");
const emulatorStart = new Trend("emulator_ready_seconds");
const firstToken = new Trend("tutor_first_token_seconds");
const refused = new Rate("refused_busy");

const THRESHOLDS = {
  browse: { http_req_failed: ["rate<0.01"], "http_req_duration{kind:page}": ["p(95)<1500"] },
  compile: { refused_busy: ["rate<0.05"], compile_seconds: ["p(95)<60"] },
  emulate: { refused_busy: ["rate<0.05"], emulator_ready_seconds: ["p(95)<15"] },
  tutor: { refused_busy: ["rate<0.10"], tutor_first_token_seconds: ["p(95)<90"] },
};

export const options = {
  scenarios: { students: { executor: "constant-vus", vus: VUS, duration: DURATION, gracefulStop: "2m" } },
  thresholds: THRESHOLDS[FEATURE],
  summaryTrendStats: ["avg", "p(50)", "p(95)", "max"],
};

// A lab's own code, read once: the build compiles what a student would send.
export function setup() {
  if (FEATURE !== "compile" && FEATURE !== "emulate") return {};
  const res = http.get(`${RUNNER}/api/build/labs/nucleo-g474re/ST-26`);
  check(res, { "lab source": (r) => r.status === 200 });
  const files = res.json("files");
  if (FEATURE === "emulate") {
    const build = http.post(`${RUNNER}/api/build`, JSON.stringify({ board: "nucleo-g474re", lab: "ST-26", files }), {
      headers: { "Content-Type": "application/json" },
      timeout: "6m",
    });
    return { files, firmware: build.json("firmware") };
  }
  return { files };
}

function browse() {
  for (const path of ["/", "/local-config.json", "/manifest.webmanifest"]) {
    const res = http.get(`${BASE}${path}`, { tags: { kind: "page" } });
    check(res, { "page ok": (r) => r.status === 200 || r.status === 404 });
  }
  sleep(5 + Math.random() * 10); // reading
}

function compile(data) {
  // Each student changes their code (a comment would not do: the build cache would answer).
  const name = Object.keys(data.files).find((f) => /\.(c|cpp)$/.test(f)) || Object.keys(data.files)[0];
  const files = { ...data.files, [name]: `${data.files[name]}\nvolatile int load_probe_${__VU}_${__ITER} = ${__ITER};\n` };
  const started = Date.now();
  const res = http.post(`${RUNNER}/api/build`, JSON.stringify({ board: "nucleo-g474re", lab: "ST-26", files }), {
    headers: { "Content-Type": "application/json" },
    timeout: "6m",
  });
  refused.add(res.status === 429);
  if (res.status === 200 && res.json("ok") === true) compileTime.add((Date.now() - started) / 1000);
  check(res, { "compiled or queued politely": (r) => (r.status === 200 && r.json("ok") === true) || r.status === 429 });
  sleep(60 + Math.random() * 60); // reading the result, editing
}

function emulate(data) {
  const url = RUNNER.replace(/^http/, "ws") + "/api/emulate";
  const started = Date.now();
  let ready = false;
  ws.connect(url, {}, (socket) => {
    socket.on("open", () => socket.send(JSON.stringify({ v: 1, type: "load", board: "nucleo-g474re", format: "elf", url: data.firmware })));
    socket.on("message", (text) => {
      const msg = JSON.parse(text);
      if (msg.type === "ready" && !ready) {
        ready = true;
        emulatorStart.add((Date.now() - started) / 1000);
        socket.send(JSON.stringify({ v: 1, type: "serial", data: "hello\n" }));
      }
      if (msg.type === "status" && msg.state === "error") {
        refused.add(msg.reason === "busy");
        socket.close();
      }
    });
    socket.setTimeout(() => socket.close(), 30000); // a student watches the board for a while
  });
  if (ready) refused.add(false);
  sleep(20 + Math.random() * 20);
}

function tutor() {
  const started = Date.now();
  const res = http.post(
    `${API}/api/assistant/chat`,
    JSON.stringify({ question: "How do I compute the PWM frequency of an STM32 timer?", locale: "en", mode: "tutor" }),
    { headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, timeout: "10m" },
  );
  refused.add(res.status === 429);
  if (res.status === 200) {
    // k6 reads the whole stream. The first word, as the student sees it (queue included): the
    // wall time minus what the server spent after its first token (its timing event).
    const wall = (Date.now() - started) / 1000;
    const first = /"firstTokenMs":\s*([0-9]+)/.exec(res.body || "");
    const total = /"totalMs":\s*([0-9]+)/.exec(res.body || "");
    firstToken.add(first && total ? wall - (Number(total[1]) - Number(first[1])) / 1000 : wall);
  }
  sleep(120 + Math.random() * 120); // reading the answer, working
}

export default function (data) {
  // Students do not all click in the same instant: each one starts within the first 20 s.
  if (__ITER === 0) sleep(Math.random() * 20);
  ({ browse, compile, emulate, tutor })[FEATURE](data);
}
