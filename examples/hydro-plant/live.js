const $ = (id) => document.getElementById(id);
const body = document.body;
const stage = $("stage");
const canvas = $("flow");
const ctx = canvas.getContext("2d");
const svgs = [...document.querySelectorAll("#world svg")];
const still = matchMedia("(prefers-reduced-motion: reduce)");
const { W: VW, H: VH, flows, waves, elec, masks, boxes, units, phases } = DATA;
const PARTS = makeParts(iso, DATA.P, DATA.parts);
const LEN = 8.5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hu = (v, d = 0) => v.toLocaleString("hu-HU", { minimumFractionDigits: d, maximumFractionDigits: d });

const state = { mode: "phase", playing: !still.matches, phase: 0, t: 0, load: 1, loadX: 1, spill: false, spillX: 0, gate: 0, spin: 0, angle: 0, clock: 0, wall: 0, vane: -1, elecClock: 0, pick: null, isolate: false, view: "metszet", lit: false };
const levels = Object.fromEntries(flows.map((f) => [f.id, 0]));

const gateNode = document.querySelector("[data-gate]");
const spillGates = [...document.querySelectorAll("[data-spillgate]")];
const sheets = [...document.querySelectorAll("[data-sheet]")];
const bladeSets = ["back", "front"].map((side) => [...document.querySelector(`[data-blades="${side}"]`).children]);
const vaneNodes = [...document.querySelectorAll("[data-vane]")];
const rotorNodes = [...document.querySelectorAll("[data-rotor]")];
const keyNode = document.querySelector("[data-keys]");
const coilNodes = [0, 1, 2].map((w) => [...document.querySelectorAll(`.coil[data-w="${w}"]`)]);
const wins = [...document.querySelectorAll(".win")];
const items = [...document.querySelectorAll("#world .it")];

const view = { x: 0, y: 0, s: 1 };
const aim = { x: 0, y: 0, s: 1 };
let size = { w: 1, h: 1, dpr: 1 };
let home = { x: 0, y: 0, s: 1 };
let following = false;

function safe() {
  const small = size.w <= 760;
  const deck = $("deck").getBoundingClientRect();
  const bar = $("bar").getBoundingClientRect();
  if (small) return { l: 4, r: 4, t: 138, b: size.h - deck.top + 4 };
  return { l: 20, r: 20, t: 80, b: size.h - bar.top + 4 };
}
function fit(box, limit = 9) {
  const m = safe();
  const w = size.w - m.l - m.r;
  const h = Math.max(120, size.h - m.t - m.b);
  const s = Math.min(w / (box[2] - box[0]), h / (box[3] - box[1]), limit);
  return { s, x: (box[0] + box[2]) / 2 - (m.l + w / 2) / s, y: (box[1] + box[3]) / 2 - (m.t + h / 2) / s };
}
function resize() {
  const keep = Math.abs(aim.s - home.s) < 1e-6 && Math.abs(aim.x - home.x) < 1e-3;
  size = { w: stage.clientWidth, h: stage.clientHeight, dpr: Math.min(2, devicePixelRatio || 1) };
  canvas.width = Math.round(size.w * size.dpr);
  canvas.height = Math.round(size.h * size.dpr);
  home = fit([22, 22, VW - 22, VH - 22]);
  if (keep || view.s === 1) {
    Object.assign(aim, home);
    Object.assign(view, home);
  }
  applyView(true);
  wake();
}
let lastBox = "";
function applyView(force) {
  const box = `${view.x.toFixed(3)} ${view.y.toFixed(3)} ${(size.w / view.s).toFixed(3)} ${(size.h / view.s).toFixed(3)}`;
  if (box === lastBox && !force) return;
  lastBox = box;
  for (const s of svgs) s.setAttribute("viewBox", box);
}
function zoomAt(px, py, factor) {
  const s = clamp(aim.s * factor, home.s * 0.7, home.s * 14);
  const wx = aim.x + px / aim.s;
  const wy = aim.y + py / aim.s;
  Object.assign(aim, { s, x: wx - px / s, y: wy - py / s });
  setFollow(false);
  wake();
}
function focusUnit(id, limit = 6) {
  const b = boxes[id];
  if (!b) return;
  const p = 0.22 * Math.max(b[2] - b[0], b[3] - b[1]) + 14;
  Object.assign(aim, fit([b[0] - p, b[1] - p, b[2] + p, b[3] + p], limit));
  wake();
}
function setFollow(on) {
  following = on;
  $("follow").setAttribute("aria-pressed", String(on));
  if (on) followPhase();
}
function followPhase() {
  if (!following || state.pick) return;
  if (state.mode === "cont") Object.assign(aim, home);
  else {
    const b = phases[state.phase].units.map((id) => boxes[id]).filter(Boolean);
    const q = [0, 1, 2, 3].map((i) => (i < 2 ? Math.min(...b.map((v) => v[i])) : Math.max(...b.map((v) => v[i]))));
    const f = phases[state.phase].frame ?? q;
    Object.assign(aim, fit([f[0] - 30, f[1] - 24, f[2] + 30, f[3] + 24], 4));
  }
  wake();
}
function goHome() {
  setFollow(false);
  Object.assign(aim, home);
  wake();
}

function point(p, u, out) {
  const n = p.length / 2 - 1;
  const f = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const k = f - i;
  out[0] = p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * k;
  out[1] = p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * k;
  return out;
}
const STYLE = {
  water: { ink: "172,226,248", w: 1.15, a: 0.95, len: 0.13, head: 1.05 },
  eddy: { ink: "172,226,248", w: 0.9, a: 0.7, len: 0.3, head: 0 },
  river: { ink: "150,205,230", w: 0.9, a: 0.55, len: 0.34, head: 0 },
  spill: { ink: "214,240,250", w: 1.15, a: 0.85, len: 0.12, head: 0 },
  foam: { ink: "225,245,252", w: 1.5, a: 0.8, len: 0.03, head: 1.1 },
  ladder: { ink: "172,226,248", w: 1, a: 0.8, len: 0.12, head: 0 },
};
const maskPaths = Object.fromEntries(Object.entries(masks).map(([name, polys]) => [name, polys.map((poly) => {
  const p = new Path2D();
  p.rect(-4000, -4000, 9000, 9000);
  poly.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
})]));
const useMask = (name) => maskPaths[name].forEach((p) => ctx.clip(p, "evenodd"));
const erase = DATA.erase.map((d) => new Path2D(d));
const HIDDEN = new Set(["intake", "pipe", "scroll", "draft", "eddy"]);
const OWNER = { intake: "gereb", pipe: "nyomocso", scroll: "csigahaz", draft: "szivocso", eddy: "szivocso", river: "alviz", strip: "alviz", spill: "arapaszto", foam: "arapaszto", wash: "arapaszto", ladder: "hallepcso" };
const a0 = [0, 0];

function drawFlow(f) {
  const level = levels[f.id];
  if (level < 0.01) return;
  if (f.shell && state.view === "metszet") return;
  const st = STYLE[f.style];
  let alpha = st.a * Math.min(1, level);
  if (state.view === "kulso" && HIDDEN.has(f.id)) alpha *= 0.42;
  if (state.pick && OWNER[f.id] !== state.pick) alpha *= state.isolate ? 0.08 : 0.35;
  ctx.save();
  if (state.view === "metszet" && f.style !== "water") useMask("open");
  if (state.view !== "kulso" && f.mask) useMask(f.mask);
  if (state.view === "kulso" && !HIDDEN.has(f.id)) useMask("building");
  if (f.id === "wash" || f.id === "foam") useMask("pipe");
  const shrink = Math.min(1, (home.s / view.s) ** 0.45);
  const thin = Math.max(st.w * shrink, 0.9 / view.s);
  const head = st.head * shrink;
  const bright = new Path2D();
  const heads = new Path2D();
  const clock = f.style === "ladder" ? state.wall : f.style === "spill" || f.style === "foam" ? state.wall : state.clock;
  f.lanes.forEach((lane, li) => {
    const n = f.density;
    for (let i = 0; i < n; i++) {
      const off = (((li * 0.6180339) % 1) + i) / n;
      const u = (clock / lane.t + off) % 1;
      const from = Math.max(0, u - st.len / lane.t);
      if (u - from < 1e-4) continue;
      point(lane.p, from, a0);
      bright.moveTo(a0[0], a0[1]);
      point(lane.p, (from + u) / 2, a0);
      bright.lineTo(a0[0], a0[1]);
      point(lane.p, u, a0);
      bright.lineTo(a0[0], a0[1]);
      if (st.head && (i + li) % 2 === 0) {
        heads.moveTo(a0[0] + head, a0[1]);
        heads.arc(a0[0], a0[1], head, 0, 7);
      }
    }
  });
  
  ctx.strokeStyle = `rgba(${st.ink},${(alpha * 0.8).toFixed(3)})`;
  ctx.lineWidth = thin;
  ctx.stroke(bright);
  if (st.head) {
    ctx.fillStyle = `rgba(232,248,255,${alpha.toFixed(3)})`;
    ctx.fill(heads);
  }
  ctx.restore();
}

const lineOf = (flat) => {
  const pts = [];
  const cum = [0];
  for (let i = 0; i < flat.length; i += 2) {
    pts.push([flat[i], flat[i + 1]]);
    const n = pts.length;
    if (n > 1) cum.push(cum[n - 2] + Math.hypot(pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]));
  }
  return { pts, cum, total: cum[cum.length - 1] };
};
const LOW = lineOf(elec.low);
const HIGH = lineOf(elec.high);
function onLine(line, d) {
  const { pts, cum } = line;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const k = clamp((d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), 0, 1);
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
}
function dash(line, share, alpha, shift = 0) {
  if (alpha < 0.01 || share <= 0) return;
  const end = line.total * Math.min(1, share);
  const k = Math.min(1, (home.s / view.s) ** 0.4);
  ctx.beginPath();
  ctx.moveTo(line.pts[0][0], line.pts[0][1]);
  for (let i = 1; i < line.pts.length && line.cum[i] < end; i++) ctx.lineTo(line.pts[i][0], line.pts[i][1]);
  const e = onLine(line, end);
  ctx.lineTo(e[0], e[1]);
  ctx.lineDashOffset = -shift;
  ctx.lineCap = "butt";
  ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.16).toFixed(3)})`;
  ctx.lineWidth = 5 * k;
  ctx.setLineDash([]);
  ctx.stroke();
  ctx.setLineDash([6 * k, 4.2 * k]);
  ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
  ctx.lineWidth = Math.max(1.8 * k, 1.3 / view.s);
  ctx.stroke();
  ctx.setLineDash([]);
}
function glow(p, size0, alpha) {
  if (alpha < 0.01) return;
  const r = size0 * Math.min(1, (home.s / view.s) ** 0.4);
  const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.16, `rgba(255,255,255,${alpha * 0.85})`);
  g.addColorStop(0.3, `rgba(235,245,250,${alpha * 0.28})`);
  g.addColorStop(1, "rgba(235,245,250,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p[0], p[1], r, 0, 7);
  ctx.fill();
}
const TR_AT = onLine(HIGH, 0);
function drawEnergy() {
  const pick = state.pick && !["generator", "trafo", "kapcsolo", "tavvezetek", "fogyaszto"].includes(state.pick) ? 0.3 : 1;
  const shift = state.elecClock * 26;
  if (state.mode === "cont") {
    dash(LOW, 1, 0.9 * pick, shift);
    dash(HIGH, 1, 0.9 * pick, shift);
    for (let i = 0; i < 2; i++) glow(onLine(LOW, ((state.elecClock * 0.36 + i / 2) % 1) * LOW.total), 9, pick);
    for (let i = 0; i < 4; i++) glow(onLine(HIGH, ((state.elecClock * 0.13 + i / 4) % 1) * HIGH.total), 11, pick);
    return;
  }
  const t = state.t;
  if (state.phase === 4) {
    const grow = ease(1, 3.4, t);
    dash(LOW, grow, pick, shift);
    if (t > 1) glow(onLine(LOW, LOW.total * (t < 3.4 ? grow : (state.elecClock * 0.4) % 1)), 10, pick);
  }
  if (state.phase === 5) {
    dash(LOW, 1, 0.45 * pick, shift);
    glow(onLine(LOW, ((state.elecClock * 0.4) % 1) * LOW.total), 8, 0.6 * pick);
    const jump = ease(0, 0.7, t) * (1 - ease(0.9, 2, t));
    glow([TR_AT[0] + 14, TR_AT[1] - 8], 46, 0.5 * jump * pick);
    const grow = highShare();
    dash(HIGH, grow, pick, shift);
    if (t > 1.1) glow(onLine(HIGH, HIGH.total * (grow < 1 ? grow : (state.elecClock * 0.16) % 1)), 13, pick);
  }
}
const highShare = () => clamp((state.t - 1.1) / 4.6, 0, 1) ** 0.9;

function drawWaves() {
  ctx.lineWidth = Math.max(0.7, 0.6 / view.s);
  const near = state.pick && state.pick !== "tarozo" ? 0.12 : 0.3;
  ctx.strokeStyle = `rgba(150,205,230,${near})`;
  ctx.beginPath();
  for (const w of waves) {
    if (w.front && state.view === "metszet") continue;
    for (let i = 0; i < w.p.length; i += 2) {
      const y = w.p[i + 1] + 1.1 * Math.sin(i * 0.42 + w.phase - state.wall * 1.1) + 0.5 * Math.sin(i * 0.19 + state.wall * 0.7 + w.phase * 2);
      if (i) ctx.lineTo(w.p[i], y);
      else ctx.moveTo(w.p[i], y);
    }
  }
  ctx.stroke();
}
function paint() {
  const k = view.s * size.dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const over = flows.filter((f) => ["spill", "foam", "wash"].includes(f.id));
  if (state.spillX > 0.01) {
    over.forEach(drawFlow);
    if (state.view !== "rontgen") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000";
      for (const p of erase) ctx.fill(p);
      ctx.globalCompositeOperation = "source-over";
    }
  }
  if (!state.isolate) drawWaves();
  for (const f of flows) {
    if (over.includes(f)) continue;
    ctx.lineCap = "round";
    drawFlow(f);
  }
  drawEnergy();
}

const shiftOf = ([x, y], k) => `translate(${(x * k).toFixed(2)} ${(y * k).toFixed(2)})`;
let shownAngle = null;
function pose() {
  gateNode.setAttribute("transform", shiftOf(DATA.gate, state.gate));
  for (const g of spillGates) g.setAttribute("transform", shiftOf(DATA.spillGate, state.spillX));
  for (const s of sheets) s.style.opacity = (state.spillX ** 0.7).toFixed(3);
  const inside = state.view !== "kulso";
  const opening = operate(state.loadX).vane * (state.mode === "phase" && state.phase < 2 ? 0.18 : 1);
  state.vane = state.vane < 0 ? opening : state.vane + (opening - state.vane) * 0.12;
  if (inside) {
    const v = PARTS.vanes(state.vane);
    for (const n of vaneNodes) n.setAttribute("d", v[n.dataset.vane]);
    if (shownAngle !== state.angle) {
      shownAngle = state.angle;
      const b = PARTS.blades(-state.angle);
      [b.back, b.front].forEach((list, side) => {
        const nodes = bladeSets[side];
        for (let i = 0; i < nodes.length / 2; i++) {
          nodes[i * 2].setAttribute("d", list[i]?.d ?? "");
          nodes[i * 2 + 1].setAttribute("d", list[i]?.edge ?? "");
        }
      });
      const p = PARTS.poles(-state.angle);
      for (const n of rotorNodes) n.setAttribute("d", p[n.dataset.rotor]);
      keyNode.setAttribute("d", PARTS.keys(-state.angle));
    }
    const live = state.mode === "cont" || state.phase >= 4 ? Math.min(1, state.spin) : 0;
    coilNodes.forEach((nodes, w) => {
      const e = live * Math.max(0, Math.cos(state.angle * 3 - (w * 2 * Math.PI) / 3)) ** 2;
      const c = Math.round(120 + 135 * e);
      for (const n of nodes) {
        n.style.stroke = `rgb(${c},${c},${c})`;
        n.style.strokeWidth = (1 + 1.1 * e).toFixed(2);
      }
    });
  }
}
function setWins() {
  let on;
  if (state.mode === "cont") {
    const order = ["felviz", "nyomocso", "turbina", "alviz", "kv15", "fel", "kv400"];
    on = [order[Math.floor(state.wall / 1.1) % order.length]];
  } else if (state.phase === 5) on = [state.t < 2 ? "fel" : "kv400"];
  else on = [["felviz", "nyomocso", "turbina", "alviz", "kv15"][state.phase]];
  for (const w of wins) w.toggleAttribute("data-on", on.includes(w.dataset.win));
}

function targets() {
  const out = {};
  for (const f of flows) {
    if (["spill", "foam", "wash"].includes(f.id)) out[f.id] = state.spillX;
    else if (f.id === "ladder") out[f.id] = 0.8;
    else if (f.id === "strip") out[f.id] = 0.45;
    else if (state.mode === "cont") out[f.id] = 0.85;
    else {
      const p = f.phase - 1;
      out[f.id] = p === state.phase ? 1 : p < state.phase ? 0.32 : f.id === "river" ? 0.2 : 0;
      if (f.id === "intake") out[f.id] *= ease(0.15, 0.7, state.gate);
    }
  }
  return out;
}
function advance(dt) {
  const calm = still.matches;
  const follow = (x, to, tau) => (calm ? to : Math.abs(to - x) < 1e-4 ? to : x + (to - x) * (1 - Math.exp(-dt / tau)));
  const run = state.playing ? dt : 0;
  state.loadX = follow(state.loadX, state.load, 0.35);
  const pace = 0.3 + 0.75 * state.loadX;
  state.clock += run * pace;
  state.wall += run;
  state.elecClock += run * pace;
  state.spillX = follow(state.spillX, state.spill ? 1 : 0, 0.7);
  const gateTo = state.mode === "phase" && state.phase === 0 && state.t < 0.9 ? 0 : 1;
  if (state.playing || calm) state.gate = follow(state.gate, gateTo, gateTo ? 0.9 : 0.25);
  const spinTo = state.mode === "cont" || state.phase >= 2 ? 1 : 0;
  if (state.playing || calm) state.spin = follow(state.spin, spinTo, spinTo ? 1 : 0.6);
  state.angle = (state.angle + run * state.spin * 2.9 * pace) % (Math.PI * 2);
  const to = targets();
  for (const id of Object.keys(levels)) levels[id] = follow(levels[id], to[id], 0.45);
  if (state.mode === "phase" && state.playing) {
    state.t += dt;
    if (state.t >= LEN) setPhase((state.phase + 1) % 6, true);
  }
  const reach = state.mode === "cont" || (state.phase === 5 && highShare() >= 1);
  if (reach !== state.lit) {
    state.lit = reach;
    body.toggleAttribute("data-lit", reach);
  }
  const q = calm ? 1 : 1 - Math.exp(-dt / 0.16);
  const cx = size.w / 2;
  const cy = size.h / 2;
  const s = Math.exp(Math.log(view.s) + (Math.log(aim.s) - Math.log(view.s)) * q);
  const gx = view.x + cx / view.s;
  const gy = view.y + cy / view.s;
  const tx = aim.x + cx / aim.s;
  const ty = aim.y + cy / aim.s;
  const near = Math.abs(aim.s / view.s - 1) < 5e-4 && Math.hypot(tx - gx, ty - gy) * view.s < 0.2;
  if (near) Object.assign(view, aim);
  else Object.assign(view, { s, x: gx + (tx - gx) * q - cx / s, y: gy + (ty - gy) * q - cy / s });
  return near;
}

const stepBars = [];
phases.forEach((p, i) => {
  const li = document.createElement("li");
  const b = document.createElement("button");
  b.dataset.n = i + 1;
  b.append(`${i + 1}. ${p.short}`);
  b.setAttribute("aria-label", `${i + 1}. fázis: ${p.title}`);
  const bar = document.createElement("i");
  b.append(bar);
  b.addEventListener("click", () => jump(i));
  li.append(b);
  $("steps").append(li);
  stepBars.push({ b, bar });
});
function markUnits() {
  const on = state.mode === "phase" ? phases[state.phase].units : [];
  for (const n of items) {
    n.toggleAttribute("data-on", on.includes(n.dataset.u));
    n.toggleAttribute("data-sel", Boolean(state.pick) && n.dataset.u === state.pick);
  }
}
function caption() {
  if (state.mode === "cont") {
    $("cap-n").textContent = "Folyamatos üzem";
    $("cap-energy").textContent = "Víz → mechanikai → villamos energia";
    $("cap-title").textContent = "Az egész lánc egyszerre dolgozik";
    $("cap-text").textContent = "A terhelés csúszkájával változik a vízhozam, a vezetőlapátok nyitása és a hálózatra adott teljesítmény.";
  } else {
    const p = phases[state.phase];
    $("cap-n").textContent = `${state.phase + 1}/6`;
    $("cap-energy").textContent = p.energy;
    $("cap-title").textContent = p.title;
    $("cap-text").textContent = p.text;
  }
  stepBars.forEach(({ b }, i) => (state.mode === "phase" && i === state.phase ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
}
function setPhase(i, flowing = false) {
  state.phase = i;
  state.t = 0;
  if (!flowing && still.matches) state.t = LEN * 0.8;
  if (i === 0) state.elecClock = 0;
  caption();
  markUnits();
  followPhase();
  wake();
}
function jump(i) {
  setMode("phase");
  setPhase((i + 6) % 6);
  if (still.matches) state.t = LEN * 0.8;
}
function setMode(mode) {
  if (state.mode === mode) return;
  state.mode = mode;
  body.dataset.mode = mode;
  $("cont").setAttribute("aria-pressed", String(mode === "cont"));
  if (mode === "cont") followPhase();
  caption();
  markUnits();
  wake();
}
function setPlaying(on) {
  state.playing = on;
  $("play-text").textContent = on ? "Szünet" : "Lejátszás";
  $("play-icon").setAttribute("d", on ? "M5 3v10M11 3v10" : "M4.5 2.800v10.400L13 8z");
  wake();
}
function setView(v) {
  state.view = v;
  body.dataset.view = v;
  for (const b of document.querySelectorAll("[data-view-set]")) b.setAttribute("aria-pressed", String(b.dataset.viewSet === v));
  wake();
}
function setLoad(v) {
  state.load = v / 100;
  $("load").value = v <= 100 ? ((v - 40) * 50) / 60 : 50 + ((v - 100) * 50) / 15;
  const o = operate(state.load);
  const label = v < 70 ? "Alacsony" : v <= 105 ? "Névleges" : "Csúcsüzem";
  $("load-out").textContent = `${label} · ${v}%`;
  $("load").setAttribute("aria-valuetext", `${label}, ${v} százalék, ${hu(o.grid)} megawatt`);
  $("r-q").textContent = `${hu(o.flow)} m³/s`;
  $("r-h").textContent = `${hu(o.net, 1)} m`;
  $("r-eta").textContent = `${hu(o.turbine * 100, 1)}%`;
  $("r-n").textContent = `${PLANT.speed} 1/min`;
  $("r-p").textContent = `${hu(o.grid)} MW`;
  $("r-i").textContent = `${hu(o.lowAmps / 1000, 1)} kA / ${hu(o.highAmps)} A`;
  wake();
}
const INSIDE = new Set(["csigahaz", "turbina", "szivocso", "generator", "vezerlo", "gereb"]);
function pick(id) {
  state.pick = id;
  body.toggleAttribute("data-pick", Boolean(id));
  if (!id) setIsolate(false);
  $("card").hidden = !id;
  if (id) {
    const u = units[id];
    $("card-name").textContent = u.name;
    $("card-role").textContent = u.role;
    $("card-energy").textContent = u.energy;
    $("card-fact").textContent = u.fact;
    if (state.view === "kulso" && INSIDE.has(id)) setView("metszet");
    if (state.view === "metszet" && id === "hallepcso") setView("kulso");
    openParts(false);
  }
  for (const b of $("parts").children) b.setAttribute("aria-pressed", String(b.dataset.unit === id));
  markUnits();
  wake();
}
function setIsolate(on) {
  state.isolate = on;
  body.toggleAttribute("data-iso", on);
  $("card-iso").setAttribute("aria-pressed", String(on));
  wake();
}
function openParts(on) {
  $("parts").hidden = !on;
  $("parts-toggle").setAttribute("aria-expanded", String(on));
}
for (const [id, u] of Object.entries(units)) {
  const b = document.createElement("button");
  b.textContent = u.name;
  b.dataset.unit = id;
  b.addEventListener("click", () => {
    pick(id);
    focusUnit(id);
  });
  $("parts").append(b);
}

for (const b of document.querySelectorAll("[data-view-set]")) b.addEventListener("click", () => setView(b.dataset.viewSet));
$("parts-toggle").addEventListener("click", () => openParts($("parts").hidden));
$("zoom-in").addEventListener("click", () => zoomAt(size.w / 2, size.h / 2, 1.5));
$("zoom-out").addEventListener("click", () => zoomAt(size.w / 2, size.h / 2, 1 / 1.5));
$("follow").addEventListener("click", () => {
  if (following) goHome();
  else {
    pick(null);
    setFollow(true);
  }
});
$("reset").addEventListener("click", () => {
  pick(null);
  goHome();
});
$("card-close").addEventListener("click", () => pick(null));
$("card-zoom").addEventListener("click", () => focusUnit(state.pick));
$("card-iso").addEventListener("click", () => setIsolate(!state.isolate));
$("play").addEventListener("click", () => setPlaying(!state.playing));
$("prev").addEventListener("click", () => jump(state.phase - 1));
$("next").addEventListener("click", () => jump(state.phase + 1));
$("cont").addEventListener("click", () => {
  if (state.mode === "cont") jump(0);
  else {
    setMode("cont");
    if (!still.matches) setPlaying(true);
  }
});
$("spill").addEventListener("click", () => {
  state.spill = !state.spill;
  $("spill").setAttribute("aria-pressed", String(state.spill));
  $("spill").textContent = state.spill ? "Árapasztó zárása" : "Árapasztó nyitása";
  if (!still.matches && !state.playing) setPlaying(true);
  wake();
});
$("load").addEventListener("input", (e) => {
  const x = Number(e.target.value);
  setLoad(Math.round(x <= 50 ? 40 + (x * 60) / 50 : 100 + ((x - 50) * 15) / 50));
});
for (const b of document.querySelectorAll("[data-load]")) b.addEventListener("click", () => setLoad(Number(b.dataset.load)));

const pointers = new Map();
let press = null;
stage.addEventListener("wheel", (e) => {
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)));
}, { passive: false });
stage.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  press = pointers.size === 1 ? { x: e.clientX, y: e.clientY, moved: false, target: e.target } : { moved: true };
});
stage.addEventListener("pointermove", (e) => {
  const last = pointers.get(e.pointerId);
  if (!last) return;
  const now = [e.clientX, e.clientY];
  if (pointers.size === 1) {
    if (!press.moved && Math.hypot(now[0] - press.x, now[1] - press.y) > 5) {
      press.moved = true;
      setFollow(false);
      stage.setPointerCapture(e.pointerId);
      stage.classList.add("drag");
    }
    if (press.moved) {
      aim.x -= (now[0] - last[0]) / aim.s;
      aim.y -= (now[1] - last[1]) / aim.s;
      const lim = [VW, VH];
      aim.x = clamp(aim.x, -size.w / aim.s + 60, lim[0] - 60);
      aim.y = clamp(aim.y, -size.h / aim.s + 60, lim[1] - 60);
    } else return;
  } else {
    const other = [...pointers].find(([id]) => id !== e.pointerId)[1];
    const d0 = Math.hypot(last[0] - other[0], last[1] - other[1]) || 1;
    const d1 = Math.hypot(now[0] - other[0], now[1] - other[1]) || 1;
    zoomAt((now[0] + other[0]) / 2, (now[1] + other[1]) / 2, d1 / d0);
    aim.x -= (now[0] - last[0]) / 2 / aim.s;
    aim.y -= (now[1] - last[1]) / 2 / aim.s;
  }
  pointers.set(e.pointerId, now);
  wake();
});
const release = (e) => {
  if (!pointers.delete(e.pointerId)) return;
  stage.classList.remove("drag");
  if (e.type === "pointerup" && press && !press.moved) {
    const hit = press.target.closest?.("[data-u]");
    openParts(false);
    pick(hit && units[hit.dataset.u] ? hit.dataset.u : null);
  }
};
stage.addEventListener("pointerup", release);
stage.addEventListener("pointercancel", release);
stage.addEventListener("dblclick", (e) => zoomAt(e.clientX, e.clientY, 2));
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const inField = e.target.closest?.("input") || (e.key === " " && e.target.closest?.("button"));
  const act = {
    ArrowRight: () => jump(state.phase + 1),
    ArrowLeft: () => jump(state.phase - 1),
    " ": () => setPlaying(!state.playing),
    "+": () => zoomAt(size.w / 2, size.h / 2, 1.3),
    "-": () => zoomAt(size.w / 2, size.h / 2, 1 / 1.3),
    0: goHome,
    1: () => setView("kulso"),
    2: () => setView("metszet"),
    3: () => setView("rontgen"),
  }[e.key];
  if (e.key === "Escape") {
    openParts(false);
    pick(null);
  } else if (act && !inField) {
    e.preventDefault();
    act();
  }
});

let frame = 0;
let last = 0;
let quiet = 0;
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
  last = now;
  const near = advance(dt);
  applyView();
  pose();
  setWins();
  stepBars.forEach(({ bar }, i) => (bar.style.transform = `scaleX(${state.mode === "phase" && i === state.phase ? Math.min(1, state.t / LEN) : 0})`));
  paint();
  quiet = state.playing || !near ? 0 : quiet + dt;
  frame = document.hidden || quiet > 3 ? 0 : requestAnimationFrame(tick);
}
function wake() {
  quiet = 0;
  if (!frame && !document.hidden) {
    last = 0;
    frame = requestAnimationFrame(tick);
  }
}
document.addEventListener("visibilitychange", wake);
addEventListener("resize", resize);

setView("metszet");
setLoad(100);
setPlaying(state.playing);
setPhase(0);
resize();
if (size.w <= 760 && !still.matches) setFollow(true);
