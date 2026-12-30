const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const SIZE = { width: 1280, height: 720 };
const FPS = 30;
const PHASE_SECONDS = 8.5;
const VIEWS = ["metszet", "kulso", "rontgen"];
const LOADS = [40, 100, 115];
const INSIDE = ["csigahaz", "turbina", "szivocso", "generator", "vezerlo", "gereb"];
const pace = (load) => 0.3 + 0.75 * (load / 100);
const loopSeconds = (load) => {
  const turn = (2 * Math.PI) / (2.9 * pace(load));
  return turn * Math.round(6.2 / turn);
};

const PRESENT_CSS = `
*{transition:none!important}
body.iso{font-family:"Liberation Sans",Arial,sans-serif!important}
button{font-size:13px}
#head h1{font-size:20px}#head .sub{font-size:14px}
#caption{width:430px}#caption h2{font-size:22px}#caption #cap-text{font-size:15px}#caption .step,#caption .step b{font-size:13px}
#readout dt{font-size:12px}#readout dd{font-size:14px}#readout,#card{width:392px}
#card{top:172px;padding:13px 16px 11px}#card h2{font-size:17px}#card dt{font-size:12.5px;margin-top:7px}#card dl{margin-top:6px}#card dd{font-size:14px;line-height:1.38}#card .row{margin-top:10px}
#parts{width:300px;max-height:none!important}#parts button{height:28px}
#steps button{font-size:12.5px;padding:0 4px}#steps button::after,#steps i{left:4px;right:4px}
.load{width:200px}.load label,.load output{font-size:12.5px}.marks button{font-size:12px}
.zoom,#follow,#card-iso{display:none!important}`;

function swap(text, from, to) {
  if (!text.includes(from)) throw new Error(`Hiányzó szövegrész: ${from}`);
  return text.replace(from, () => to);
}
function preparedHtml() {
  let html = readFileSync(join(__dirname, "..", "hydro-plant.html"), "utf8");
  html = swap(html, "</style>", `${PRESENT_CSS}</style>`);
  html = swap(html, "const u = (clock / lane.t + off) % 1;", "const u = (clock / snapped(lane.t, n, clock === state.wall ? 1 : paceNow()) + off) % 1;");
  html = swap(html, "function drawFlow(f) {", `window.__loop = 6.2;
const paceNow = () => 0.3 + 0.75 * state.load;
const snapped = (t, n, rate) => { const c = window.__loop * rate; return (c * n) / Math.max(1, Math.round((c * n) / t)); };
const steady = (rate, parts = 1) => { const c = window.__loop * paceNow(); return Math.max(1, Math.round(rate * c * parts)) / (c * parts); };
function drawFlow(f) {`);
  html = swap(html, "ctx.lineDashOffset = -shift;", "ctx.lineDashOffset = -state.elecClock * steady(26 / (10.2 * k)) * 10.2 * k;");
  html = swap(html, "state.elecClock * 0.36 + i / 2", "state.elecClock * steady(0.36, 2) + i / 2");
  html = swap(html, "state.elecClock * 0.13 + i / 4", "state.elecClock * steady(0.13, 4) + i / 4");
  html = swap(html, "- state.wall * 1.1)", "- (state.wall * 2 * Math.PI) / window.__loop)");
  html = swap(html, "+ state.wall * 0.7 + w.phase * 2)", "+ (state.wall * 2 * Math.PI) / window.__loop + w.phase * 2)");
  html = swap(html, "Math.floor(state.wall / 1.1)", "Math.floor((state.wall * 7) / window.__loop + 1e-6)");
  html = swap(html, "run * state.spin * 2.9 * pace", "run * state.spin * ((2 * Math.PI * Math.round((2.9 * pace * window.__loop) / (2 * Math.PI))) / window.__loop)");
  html = swap(html, "return { l: 20, r: 20, t: 80, b: size.h - bar.top + 4 };", "return { l: 20, r: state.pick ? 410 : 20, t: 80, b: size.h - bar.top + 4 };");
  html = swap(html, "setView(\"metszet\");\nsetLoad(100);", "window.__hydro = { state, view, aim, home: () => home, setView, setLoad, setMode, setPhase, setPlaying, pick, focusUnit, openParts, goHome, units, boxes };\nsetView(\"metszet\");\nsetLoad(100);");
  return html;
}
const CLOCK = () => {
  let queue = [];
  let id = 0;
  let now = 1000;
  window.requestAnimationFrame = (fn) => (queue.push(fn), ++id);
  window.cancelAnimationFrame = () => {};
  window.__step = (ms, times = 1) => {
    for (let i = 0; i < times; i++) {
      now += ms;
      const run = queue;
      queue = [];
      for (const fn of run) fn(now);
    }
    for (const a of document.getAnimations()) {
      a.pause();
      const loop = window.__loop * 1000;
      a.effect.updateTiming({ duration: loop / 3 });
      a.currentTime = loop * 3 + ((now - (window.__mark ?? 0)) % loop);
    }
  };
};
async function open(browser, scale) {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: scale });
  page.on("pageerror", (e) => console.log("PE", e.message));
  await page.addInitScript(CLOCK);
  await page.route("http://model.local/", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: preparedHtml() }));
  await page.goto("http://model.local/");
  await page.evaluate(() => window.__step(33, 3));
  return page;
}
async function enter(page, s) {
  await page.evaluate(async ({ s, loop }) => {
    const h = window.__hydro;
    window.__loop = loop;
    h.pick(null);
    h.goHome();
    h.setLoad(s.load);
    h.setPlaying(true);
    if (Boolean(h.state.spill) !== Boolean(s.spill)) document.getElementById("spill").click();
    if (s.phase == null) h.setMode("cont");
    else {
      h.setMode("phase");
      h.setPhase((s.phase + 5) % 6);
    }
    if (s.unit) {
      h.pick(s.unit);
      h.focusUnit(s.unit);
    }
    h.setView(s.view);
    Object.assign(h.state, { clock: 0, wall: 0, elecClock: 0, angle: 0 });
    h.openParts(Boolean(s.parts));
    if (document.activeElement) document.activeElement.blur();
  }, { s, loop: s.phase == null ? loopSeconds(s.load) : PHASE_SECONDS });
}
function scenes(units) {
  const out = [];
  for (const view of VIEWS) {
    for (let phase = 0; phase < 6; phase++) out.push({ id: `${view}-f${phase + 1}`, view, phase, load: 100, spill: false });
    for (const load of LOADS) for (const spill of [false, true]) out.push({ id: `${view}-u${load}${spill ? "-arapaszto" : ""}`, view, load, spill });
    for (const unit of units) {
      if (view === "kulso" && INSIDE.includes(unit)) continue;
      if (view === "metszet" && unit === "hallepcso") continue;
      out.push({ id: `${view}-r-${unit}`, view, unit, load: 100, spill: unit === "arapaszto" });
    }
  }
  return out;
}
module.exports = { SIZE, FPS, PHASE_SECONDS, VIEWS, LOADS, loopSeconds, open, enter, scenes };
