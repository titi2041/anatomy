const DATA = __DATA__;
const P = DATA.P;
const kit = { iso, solidSvg, lineSvg, pathOf, ring };
const PARTS = makeParts(kit, G, P, DATA.at3);
const stage = document.querySelector(".ws-stage");
const live = (name) => stage.querySelector(`[data-live="${name}"]`);
const el = { rotor: live("rotor"), vane: live("vane"), bucket: live("bucket"), rain: live("rain"), led: live("led"), lcd: live("lcd") };
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const picks = [...document.querySelectorAll("[data-pick]")];
const outputs = [...document.querySelectorAll("[data-value]")];
const items = [...stage.querySelectorAll(".it")];
const chips = [...document.querySelectorAll("[data-weather]")];
const ORDER = ["mast", "anemo", "vane", "shield", "temp", "rh", "baro", "rain", "funnel", "bucket", "pyra", "solar", "box", "mcu", "batt", "charge", "wires", "antenna"];
const GROUPS = { shield: ["shield", "temp", "rh", "baro"], rain: ["rain", "funnel", "bucket"], box: ["box", "mcu", "batt", "charge", "wires", "antenna"] };
const chunks = DATA.routes.map((name) => items.filter((item) => item.dataset.route === name).sort((a, b) => a.dataset.chunk - b.dataset.chunk));
const now = { ...WEATHER[0] };
let goal = WEATHER[0];
let locked = null, hovered = null, shown;
let turn = DATA.rotorAt, vaneAt = now.dir, vaneRate = 0, clock = 0;
let tips = 0, fill = 0, side = 1, tilt = DATA.tip, tiltRate = 0;
let frame = 0, last = 0, visible = false, said = 0;

function show() {
  const id = hovered ?? locked;
  if (id === shown) return;
  shown = id;
  stage.toggleAttribute("data-picked", Boolean(id));
  const on = new Set(id ? GROUPS[id] ?? [id] : []);
  for (const item of items) item.toggleAttribute("data-on", on.has(item.dataset.part));
  for (const pick of picks) pick.toggleAttribute("data-on", pick.dataset.pick === id);
  say();
}
function say() {
  const values = valuesOf(now, tips);
  for (const out of outputs) { const text = values[out.dataset.value] ?? ""; if (out.textContent !== text) out.textContent = text; }
  const text = shown && values[shown] ? values[shown] : `${hu(now.v, 1)} m/s ${compass(now.dir)} · ${hu(now.T, 1)} °C · ${hu(now.G)} W/m²`;
  if (readout.textContent !== text) readout.textContent = text;
  el.lcd.textContent = `${hu(panelW(now.G), 1)} W`;
}
const at = (p) => iso(p, P).map((v) => v.toFixed(1)).join(" ");
function drawRain(share) {
  if (share < 0.02 || still.matches) { if (el.rain.firstChild) el.rain.textContent = ""; return; }
  let d = "", beads = "";
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 3 + ((i * 5) % 9);
    const t = (clock * 1.5 + i * 0.37) % 1;
    const z = 134 - 55 * t;
    const x = DATA.rg[0] + r * Math.cos(a), y = DATA.rg[1] + r * Math.sin(a);
    d += `M${at([x, y, z])}L${at([x, y, Math.min(134, z + 6)])}`;
  }
  const t = (clock * 1.6) % 1;
  const [x, y] = iso([...DATA.rg, 56 - 3.4 * t], P);
  beads = `<circle class="ws-bead" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.5"/>`;
  el.rain.innerHTML = `<path class="ws-drop" d="${d}" opacity="${share.toFixed(2)}"/>${beads}`;
}
function hot(time) {
  const head = time * 26;
  chunks.forEach((list) => list.forEach((item, i) => item.toggleAttribute("data-hot", head >= 0 && i <= head && i > head - 3)));
  el.led.toggleAttribute("data-on", time > 1.7 && time < 2.5);
}
function tick(stamp) {
  const dt = last ? Math.min((stamp - last) / 1000, 1 / 30) : 1 / 60;
  last = stamp;
  const calm = still.matches;
  clock += dt;
  const ease = calm ? 1 : 1 - Math.exp(-dt / 0.7);
  for (const key of ["G", "v", "T", "RH", "p", "rain"]) now[key] += (goal[key] - now[key]) * ease;
  const sway = calm ? 0 : 5 * Math.sin(clock * 0.9) + 3 * Math.sin(clock * 2.1);
  const want = goal.dir + sway;
  if (calm) vaneAt = want;
  else for (let i = 0; i < 4; i++) { vaneRate += ((want - vaneAt) * 14 - vaneRate * 5) * dt / 4; vaneAt += vaneRate * dt / 4; }
  now.dir = vaneAt;
  el.vane.innerHTML = PARTS.weathervane(vaneAt);
  if (!calm) { turn = (turn + (revPerSecond(now.v) / MODEL.slow) * dt) % 1; el.rotor.innerHTML = PARTS.rotor(turn); }
  if (!calm && now.rain > 0.5) {
    fill += (tipsPerHour(now.rain) / 3600) * MODEL.slow * dt;
    if (fill >= 1) { fill -= 1; tips += 1; side = -side; }
  }
  const lean = side * DATA.tip;
  if (Math.abs(lean - tilt) > 1e-3 || Math.abs(tiltRate) > 1e-3) {
    if (calm) { tilt = lean; tiltRate = 0; }
    else for (let i = 0; i < 4; i++) { tiltRate += ((lean - tilt) * 260 - tiltRate * 26) * dt / 4; tilt += tiltRate * dt / 4; }
    el.bucket.innerHTML = PARTS.tipper(tilt);
  }
  drawRain(Math.min(1, now.rain / 20));
  if (!calm) hot((clock % 6) - 1);
  if (calm || clock - said > 0.25) { said = clock; say(); }
  frame = visible && !calm ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } };
function weather(index) {
  goal = WEATHER[index];
  chips.forEach((chip, i) => chip.setAttribute("aria-pressed", String(i === index)));
  run();
}
const pickOf = (target) => target.closest?.("[data-pick]")?.dataset.pick ?? target.closest?.(".it")?.dataset.part ?? null;
document.addEventListener("pointerover", (event) => { if (event.pointerType === "touch") return; hovered = pickOf(event.target); show(); });
document.addEventListener("pointerleave", () => { hovered = null; show(); });
document.addEventListener("click", (event) => {
  const chip = event.target.closest("[data-weather]");
  if (chip) return weather(Number(chip.dataset.weather));
  if (event.target.closest("a")) return;
  const id = pickOf(event.target);
  locked = id === locked ? null : id;
  if (event.pointerType === "touch") hovered = null;
  show();
});
document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const row = event.target.closest?.(".ws-legend [data-pick]");
  if (row && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); hovered = null; locked = locked === row.dataset.pick ? null : row.dataset.pick; return show(); }
  if (event.key === "Escape") { locked = hovered = null; return show(); }
  if (["1", "2", "3"].includes(event.key)) return weather(Number(event.key) - 1);
  if (event.target !== stage) return;
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  hovered = null;
  locked = ORDER[(ORDER.indexOf(locked) + step + ORDER.length + (locked ? 0 : step < 0 ? 1 : 0)) % ORDER.length];
  show();
});
new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
still.addEventListener("change", run);
say();
