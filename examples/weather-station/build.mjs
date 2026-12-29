import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import * as G from "../../kit/lathe.mjs";
import { tubePieces, tubeSvg } from "../../kit/tube.mjs";
import * as A from "../../kit/audit.mjs";
import { kitScript } from "../../scripts/inline-kit.mjs";
import { pdfButton } from "../../kit/pdf-button.mjs";
import { makeParts } from "./parts.mjs";
import * as M from "./model.mjs";
import { LABELS, LEGEND } from "./text.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const THEME = process.argv.includes("--dark") ? "dark" : "light";
const W = 900;
const H = 880;
const PLATE = { x: -98, y: -88, w: 208, d: 172, r: 9 };
const PLATE_H = 11;
const FOOT_H = 5;
const TOP = 346;

const P = k.fitProjection([...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0), [-55, 0, TOP], [55, 0, TOP]], W, H, { pad: 34, azimuth: 58, elevation: 30 });
const V = G.viewOf(P);
const KS = G.scaleOf(P);
const at = (p) => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const Ln = (d, style) => k.lineSvg(d, style);
const Dots = (points, style) => k.dotsSvg(points, style);
const path3 = (points, closed = false) => k.pathOf(points.map(at), closed);
const f2 = (v) => Math.round(v * 100) / 100;
const { add3, mul3, sub3, unit3, dot3 } = G;
const cutFace = (points) => `<path class="ws-cut" d="${path3(points, true)}"/>`;
const UP = (x, y, z = 0) => G.frameOf([x, y, z], [0, 0, 1], [1, 0, 0], [0, 1, 0]);

const R = A.recorder(P);
const record = R.solid;
let PART = "mast";
const put = (name, ref, svg, shapes = [], { bias = 0, ...rest } = {}) => R.put({ name, at: ref, bias, svg, shapes, part: PART, ...rest });

const area = (poly) => poly.reduce((a, [x, y], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return a + x * y2 - x2 * y; }, 0);
const oriented = (pts) => (area(pts) < 0 ? [...pts].reverse() : pts);
function runs(flags, want) {
  const n = flags.length;
  const out = [];
  const start = flags.findIndex((f, i) => f !== flags[(i + n - 1) % n]);
  if (start < 0) return flags[0] === want ? [Array.from({ length: n + 1 }, (_, i) => i % n)] : [];
  let run = null;
  for (let q = 0; q < n; q++) {
    const i = (start + q) % n;
    if (flags[i] === want) { run ??= [i]; run.push((i + 1) % n); } else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
  return out;
}
function prismPaths(F, poly, s0, s1) {
  const ring = area(poly) > 0 ? poly : [...poly].reverse();
  const n = ring.length;
  const w3 = (s, [x, y]) => add3(add3(add3(F.o, mul3(F.a, s)), mul3(F.u, x)), mul3(F.v, y));
  const capNear = dot3(F.a, V) > 0;
  const near = ring.map((p) => at(w3(capNear ? s1 : s0, p)));
  const far = ring.map((p) => at(w3(capNear ? s0 : s1, p)));
  const normals = ring.map(([x0, y0], i) => { const [x1, y1] = ring[(i + 1) % n]; return unit3(add3(mul3(F.u, y1 - y0), mul3(F.v, x0 - x1))); });
  const facing = normals.map((m) => dot3(m, V) > 1e-9);
  const outline = runs(facing, false).map((r) => k.pathOf(r.map((i) => near[i])));
  const crease = [];
  for (const r of runs(facing, true)) { crease.push(k.pathOf(r.map((i) => near[i]))); outline.push(k.pathOf(r.map((i) => far[i]))); }
  for (let i = 0; i < n; i++) if (facing[(i + n - 1) % n] !== facing[i]) outline.push(k.pathOf([near[i], far[i]]));
  const parts = [k.pathOf(oriented(near), true), k.pathOf(oriented(far), true)];
  const tones = [[], [], [], [], []];
  for (let i = 0; i < n; i++) if (facing[i]) {
    const quad = k.pathOf(oriented([near[i], near[(i + 1) % n], far[(i + 1) % n], far[i]]), true);
    parts.push(quad);
    tones[G.toneOf(normals[i], P)].push(quad);
  }
  tones[G.toneOf(capNear ? F.a : mul3(F.a, -1), P)].push(k.pathOf(oriented(near), true));
  return { fill: parts.join(""), outline: outline.join(""), crease: crease.join(""), top: tones[4].join(""), shades: tones.slice(0, 4).map((t) => t.join("")) };
}
function prism(name, F, poly, s0, s1, style = {}, { extra = "", inner = "", bias = 0, owner } = {}) {
  const shape = record(A.prism(F, poly, s0, s1, { name, owner }));
  const mean = (i) => poly.reduce((a, p) => a + p[i], 0) / poly.length;
  const c = add3(add3(add3(F.o, mul3(F.a, (s0 + s1) / 2)), mul3(F.u, mean(0))), mul3(F.v, mean(1)));
  put(name, c, S(prismPaths(F, poly, s0, s1), { tone: "mid", ...style, inner }) + extra, [shape], { bias });
}
const rect = (a, b, c, d) => [[a, c], [b, c], [b, d], [a, d]];
function box(name, [x0, y0, z0], [x1, y1, z1], style = {}, { r = 0.4, steps = 2, bevel = 0, extra = "", inner = "", bias = 0, owner } = {}) {
  const plan = { x: x0, y: y0, w: x1 - x0, d: y1 - y0, r };
  const shape = record(A.slab(plan, z0, z1 - z0, { name, owner }, steps));
  put(name, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], S(k.slabOf(plan, z0, z1 - z0, P, steps, bevel), { tone: "mid", ...style, inner }) + extra, [shape], { bias });
}
function turned(name, F, profile, style = {}, { extra = "", inner = "", bias = 0, steps, bevel = 0, owner, smooth } = {}) {
  const pieces = [[profile[0]]];
  for (let i = 1; i < profile.length; i++) {
    if (profile[i][0] === profile[i - 1][0]) pieces.push([profile[i]]);
    else pieces[pieces.length - 1].push(profile[i]);
  }
  const options = { bevel, ...(steps ? { steps } : {}), ...(smooth !== undefined ? { smooth } : {}) };
  const drawn = pieces.map((piece, i) => S(G.solidOf(piece, F, P, options), { tone: "mid", ...style, inner: Array.isArray(inner) ? inner[i] ?? "" : i === pieces.length - 1 ? inner : "" }));
  if (dot3(F.a, V) < 0) drawn.reverse();
  const mid = (profile[0][0] + profile[profile.length - 1][0]) / 2;
  put(name, add3(F.o, mul3(F.a, mid)), drawn.join("") + extra, pieces.map((piece) => record(A.solid(F, piece, { name, owner: owner ?? name }))), { bias });
}
const disc = (name, F, s0, s1, r, style, options) => turned(name, F, [[s0, r], [s1, r]], style, options);
const ball = (name, c, r, style = {}, owner) => put(name, c, S(G.sphereOf(c, r, P, { steps: 32 }), { tone: "mid", ...style }), [record(A.ball(c, r, { name, owner }))]);

const VA = (P.azimuth * Math.PI) / 180;
function sector(cx, cy, r0, r1, open, steps = 44) {
  const a0 = VA + open, a1 = VA + Math.PI * 2 - open;
  const arc = (r) => Array.from({ length: steps + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / steps; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
  return { ring: [...arc(r1), ...arc(r0).reverse()], ends: [a0, a1].map((a) => [r0, r1].map((r) => [cx + r * Math.cos(a), cy + r * Math.sin(a)])) };
}
function shellSvg(C, z, h, style) {
  return S(k.extrude(C.ring, z, h, P, { convex: false }), { tone: "mid", ...style }) + C.ends.map(([a, b]) => cutFace([[...a, z], [...b, z], [...b, z + h], [...a, z + h]])).join("");
}

const ROUTES = {};
function cable(name, points, r = 0.6, { tone = "mid", bend = 3, rings, touch, bundle, dots = false, wire = "" } = {}) {
  const route = G.fillet(points, Math.max(bend, r * 2.6), 10, { P, tube: r });
  R.route(name, route, r, { limp: true, touch, bundle });
  ROUTES[name] = route;
  tubePieces(route, r, P, { maxLength: 9, spacing: Math.max(0.6, Math.min(1.6, r)), ...(rings ? { rings } : {}) }).forEach((piece, i) =>
    put(`${name}:${i}`, piece.mid, tubeSvg(piece, { tone }), [A.tube(piece.points, piece.radii)], { bias: 0.05, route: name, chunk: i, wire, attrs: ` data-route="${name}" data-chunk="${i}"` }));
}

const back = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
for (const [x, y] of [...k.corners(PLATE, 20)].sort((a, b) => k.depthOf([...a, 0], P) - k.depthOf([...b, 0], P))) {
  back.push(S(k.cylinder(x, y, 7, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }), S(k.cylinder(x, y, 5.4, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
}
back.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.4), { tone: "mid", inner: Ln(k.sideSeam(PLATE, -4, P, 8), { tone: "faint" }) }));
back.push(Ln(k.planOutline(k.insetPlan(PLATE, 4.5), 0, P), { tone: "lo" }));
const screws = k.corners(PLATE, 10);
back.push(Ln(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 18)).join(""), { tone: "lo" }), Dots(screws.map(([x, y]) => at([x, y, 0])), { size: 0.6 }));
record(A.slab(PLATE, -PLATE_H, PLATE_H, { name: "stand.plate", ground: true }, 8));
const STRIP = { x: PLATE.x + 20, y: PLATE.y + PLATE.d - 12, w: PLATE.w - 40, d: 5.5, r: 1 };
back.push(S(k.slabOf(STRIP, 0, 0.6, P, 3), { tone: "lo", crease: "none" }));
const ticks = k.topTicks(STRIP.x + 4, STRIP.x + STRIP.w - 4, 4, 5, STRIP.y, 0.6, [1.8, 3.4], P);
back.push(Ln(ticks.minor, { tone: "lo" }), Ln(ticks.major, { tone: "mid" }));
const TAG = { x: 52, y: -74, w: 42, d: 18, r: 1.4 };
back.push(S(k.slabOf(TAG, 0, 0.8, P, 3), { tone: "lo", crease: "none" }), Ln(k.planOutline(k.insetPlan(TAG, 1.6), 0.8, P, 3), { tone: "faint" }));
back.push(Ln([26, 18, 22].map((w, i) => k.lineOnTop([TAG.x + 5, TAG.y + 5 + i * 4], [TAG.x + 5 + w, TAG.y + 5 + i * 4], 0.8, P)).join(""), { tone: "lo", free: true }), Dots([at([TAG.x + 38.6, TAG.y + 3.4, 0.8]), at([TAG.x + 38.6, TAG.y + 14.6, 0.8])], { size: 0.8 }));
for (const x of [-40, 0]) back.push(`<path class="ws-mouth" d="${k.planOutline({ x: x - 14, y: -74, w: 28, d: 6, r: 3 }, 0, P, 5)}"/>`);
const NORTH = [-72, 46];
back.push(S(k.cylinder(NORTH[0], NORTH[1], 13, 0, 0.8, P, 56), { tone: "lo", crease: "none" }));
const rose = k.radialTicks(NORTH[0], NORTH[1], 12.4, 32, 4, 0.8, [1.2, 2.6], P);
back.push(Ln(k.ring(NORTH[0], NORTH[1], 12.4, 0.8, P, 56), { tone: "lo" }), Ln(rose.minor, { tone: "lo" }), Ln(rose.major, { tone: "mid" }));
back.push(`<path class="ws-needle" d="${path3([[NORTH[0], NORTH[1] - 8.6, 0.8], [NORTH[0] + 2, NORTH[1], 0.8], [NORTH[0] - 2, NORTH[1], 0.8]], true)}"/>`, `<path class="ws-needle" data-tail="" d="${path3([[NORTH[0], NORTH[1] + 8.6, 0.8], [NORTH[0] + 2, NORTH[1], 0.8], [NORTH[0] - 2, NORTH[1], 0.8]], true)}"/>`);
back.push(k.faceTextSvg(k.topMatrix([NORTH[0] - 1.4, NORTH[1] - 15], 0, P, "x"), "É", { size: 6, tone: "mid" }));

const MR = 4;
PART = "mast";
const O = UP(0, 0);
turned("mast.foot", O, [[0, 17], [2.6, 17], [2.6, 7.4], [9, 7.4], [10, 6.4]], { tone: "mid" }, { bevel: 0, extra: Dots(G.dotsOf(O, 2.6, 13, 8, P, { all: true, phase: 0.2 }), { size: 1.1, tone: "hi" }) });
const COLLAR = [48, 58];
const TIERS = [[171, 181], [197, 207], [257, 267], [314, 324]];
const cuts = [10, ...COLLAR, ...TIERS.flat()];
for (let i = 0; i < cuts.length; i += 2) {
  if (cuts[i + 1] === undefined) break;
  const [z0, z1] = [cuts[i], cuts[i + 1]];
  const seam = z1 - z0 > 45 ? [z0 + (z1 - z0) * 0.5] : [];
  disc("mast.tube", O, z0, z1, MR, { tone: "hi", crease: "none" }, { inner: Ln(seam.map((z) => G.arcOf(O, z, MR, P)).join(""), { tone: "lo" }) });
}
disc("mast.collar", O, ...COLLAR, 7, { tone: "mid" }, { inner: Ln(G.arcOf(O, 50, 7, P) + G.arcOf(O, 56, 7, P), { tone: "lo" }) });
for (const [z0, z1] of TIERS) box("mast.block", [-6.5, -6, z0], [6.5, 6, z1], { tone: "mid" }, { r: 1.6, steps: 4, bevel: 0.5, inner: Ln(k.sideSeam({ x: -6.5, y: -6, w: 13, d: 12, r: 1.6 }, (z0 + z1) / 2, P, 4), { tone: "faint" }), extra: Dots([[-4.4, 6, z0 + 2.4], [4.4, 6, z0 + 2.4], [-4.4, 6, z1 - 2.4], [4.4, 6, z1 - 2.4]].map(at), { size: 0.9, tone: "hi" }) });
turned("mast.cap", UP(0, 0, 324), [[0, 4.6], [2, 4.6], [4, 2.6, 1], [4.8, 0.3, 1]], { tone: "mid" });
for (const deg of [60, 180, 300]) {
  const a = (deg * Math.PI) / 180;
  const n = [Math.cos(a), Math.sin(a), 0];
  const top = add3([0, 0, 53], mul3(n, 9.5));
  const foot = add3([0, 0, 5.6], mul3(n, 77));
  ball("leg.joint", top, 2.6, {}, "leg");
  ball("leg.joint", foot, 2.6, {}, "leg");
  disc("leg.pad", UP(foot[0], foot[1]), 0, 2, 9, { tone: "mid" }, { extra: Dots(G.dotsOf(UP(foot[0], foot[1]), 2, 6.4, 4, P, { all: true, phase: a + Math.PI / 4 }), { size: 0.9, tone: "hi" }) });
  disc("leg.stem", UP(foot[0], foot[1]), 2, 3.64, 1.7, { tone: "mid" }, { owner: "leg" });
  const F = G.frameAlong(top, unit3(sub3(foot, top)));
  const L = G.len3(sub3(foot, top));
  const t = Math.sqrt(2.6 * 2.6 - 1.7 * 1.7);
  const m = L * 0.52;
  turned("leg.tube", F, [[t, 1.7], [t + 3, 1.7], [t + 3, 2.4], [m - 4, 2.4], [m - 4, 3.3], [m + 3, 3.3], [m + 3, 1.7], [L - t, 1.7]], { tone: "hi", crease: "lo" }, { owner: "leg", inner: ["", "", Ln(G.arcOf(F, m - 1.6, 3.3, P) + G.arcOf(F, m + 0.8, 3.3, P), { tone: "lo" })] });
}

const ARM_X = 55;
for (const s of [-1, 1]) disc("mast.crossarm", G.frameOf([0, 0, 319], [s, 0, 0], [0, 1, 0], [0, 0, 1]), 6.5, ARM_X + 7, 2.4, { tone: "hi" }, { inner: Ln(G.arcOf(G.frameOf([0, 0, 319], [s, 0, 0], [0, 1, 0], [0, 0, 1]), 30, 2.4, P), { tone: "lo" }) });
const ANEMO = [-ARM_X, 0, 338];
const VANE = [ARM_X, 0, 338];
const BUCKET_O = [82, 30, 48];
const E = [Math.sin(VA), -Math.cos(VA), 0];
const D = [Math.cos(VA), Math.sin(VA), 0];
const PARTS = makeParts(k, G, P, { anemo: ANEMO, vane: VANE, bucket: { o: BUCKET_O, e: E, d: D } });
for (const [name, x] of [["anemo", -ARM_X], ["vane", ARM_X]]) {
  PART = name;
  turned(`${name}.body`, UP(x, 0, 321.4), [[0, 4.2], [2, 4.2], [2, 3.4], [12, 3.4], [13.2, 2]], { tone: "hi" }, { inner: Ln(G.arcOf(UP(x, 0, 321.4), 8.6, 3.4, P), { tone: "lo" }) });
}
PART = "anemo";
const rotorAt = 0.06;
{
  const shapes = [record(A.disc(UP(...ANEMO), -3.4, 4, 2.6, { name: "anemo.hub", owner: "anemo" }))];
  for (let i = 0; i < 3; i++) {
    const a = (rotorAt + i / 3) * Math.PI * 2;
    const out = [Math.cos(a), Math.sin(a), 0];
    shapes.push(record(A.disc(G.frameAlong(ANEMO, out), 2, PARTS.ARM - 5, 0.8, { name: "anemo.arm", owner: "anemo" })), record(A.ball(add3(ANEMO, mul3(out, PARTS.ARM)), PARTS.CUP, { name: "anemo.cup", owner: "anemo" })));
  }
  put("anemo.rotor", ANEMO, `<g data-live="rotor">${PARTS.rotor(rotorAt)}</g>`, shapes, { bias: 3 });
}
PART = "vane";
{
  const t = (M.WEATHER[0].dir * Math.PI) / 180;
  const dir = [Math.sin(t), -Math.cos(t), 0];
  const F = G.frameOf(VANE, [-dir[1], dir[0], 0], dir, [0, 0, 1]);
  put("vane.vane", VANE, `<g data-live="vane">${PARTS.weathervane(M.WEATHER[0].dir)}</g>`, [
    record(A.disc(UP(...VANE), -3.4, 4, 2.8, { name: "vane.hub", owner: "vane" })),
    record(A.disc(G.frameAlong(VANE, dir), -13, 25, 1.4, { name: "vane.rod", owner: "vane" })),
    record(A.prism(F, [[-13, -2.2], [-13, 2.2], [-22, 10], [-29, 10], [-29, -5], [-22, -5]], -0.45, 0.45, { name: "vane.fin", owner: "vane" })),
  ], { bias: 3 });
}

const SH = [-76, 0];
const SHZ = 202 + 2.5;
PART = "shield";
disc("shield.arm", G.frameOf([0, 0, 202], [-1, 0, 0], [0, 1, 0], [0, 0, 1]), 6.5, 92, 2.5, { tone: "mid" });
disc("shield.base", UP(...SH, SHZ), 0, 2, 17, { tone: "mid" }, { bevel: 0.5 });
const PITCH = 7;
const LEVELS = 6;
const plateC = sector(...SH, 13, 21, 1.36);
const lipC = sector(...SH, 19.8, 21, 1.36);
const posts = [VA + Math.PI, VA + 1.75, VA - 1.75].map((a) => [SH[0] + 16.4 * Math.cos(a), SH[1] + 16.4 * Math.sin(a)]);
let zp = SHZ + 2;
for (let i = 0; i < LEVELS; i++) {
  const z = SHZ + 2 + PITCH * (i + 1) - 2;
  for (const [x, y] of posts) disc("shield.spacer", UP(x, y), zp, z, 1.1, { tone: "lo", crease: "none" });
  put("shield.plate", [...SH, z], shellSvg(lipC, z - 3.4, 3.4, { tone: "hi", crease: "none" }) + shellSvg(plateC, z, 1, { tone: "hi" }), [record(A.extruded(lipC.ring, z - 3.4, 3.4, { name: "shield.lip", owner: "shield.plate" })), record(A.extruded(plateC.ring, z, 1, { name: "shield.plate", owner: "shield.plate" }))]);
  zp = z + 1;
}
const ROOF = zp + 3;
for (const [x, y] of posts) disc("shield.spacer", UP(x, y), zp, ROOF, 1.1, { tone: "lo", crease: "none" });
turned("shield.roof", UP(...SH, ROOF), [[0, 21.6], [2.2, 21.6], [4.4, 19.4, 1], [6.6, 14, 1], [7.8, 7, 1], [8.2, 0.02, 1]], { tone: "hi" }, { steps: 72 });
const sens = (e, d = 0) => [SH[0] + E[0] * e + D[0] * d, SH[1] + E[1] * e + D[1] * d];
PART = "temp";
{
  const F = UP(...sens(-8, 1), SHZ + 2);
  turned("temp.probe", F, [[0, 2.6], [5, 2.6], [5, 1.5], [27, 1.5], [28.2, 0.9, 1], [28.8, 0.2, 1]], { tone: "hi", lit: true }, { inner: [Ln(G.arcOf(F, 2.6, 2.6, P), { tone: "lo" })] });
}
PART = "rh";
{
  const F = UP(...sens(0, 1), SHZ + 2);
  const mesh = Ln([14, 16, 18, 20, 22, 24].map((s) => G.arcOf(F, s, 3.1, P)).join(""), { tone: "lo" }) + k.fadedSvg(G.ribsOf(F, 12, 26, 3.1, 18, P, { fade: [0.1, 0.5] }), { tone: "lo" });
  turned("rh.probe", F, [[0, 3.3], [4, 3.3], [4, 2.5], [12, 2.5], [12, 3.1], [26, 3.1], [27.6, 2, 1], [28.2, 0.3, 1]], { tone: "hi", lit: true }, { inner: mesh });
}
PART = "baro";
{
  const [bx, by] = sens(8.4, 1);
  const F = G.frameOf([bx, by, SHZ + 2], [0, 0, 1], E, D);
  prism("baro.case", F, rect(-3.6, 3.6, -2.4, 2.4), 0, 16, { tone: "hi", lit: true }, { extra: Ln([4, 8].map((z) => path3([[-3.6, z], [3.6, z]].map(([e, q]) => add3([bx + D[0] * 2.4, by + D[1] * 2.4, SHZ + 2 + q], mul3(E, e))))).join(""), { tone: "lo" }) });
  turned("baro.port", UP(bx, by, SHZ + 18), [[0, 1.8], [2, 1.8], [2, 1], [5, 1], [5.4, 1.4], [7, 0.8]], { tone: "mid" });
}

PART = "pyra";
const PY = [78, 0];
disc("pyra.arm", G.frameOf([0, 0, 262], [1, 0, 0], [0, 1, 0], [0, 0, 1]), 6.5, 90, 2.4, { tone: "mid" });
box("pyra.plate", [PY[0] - 13, -11, 264.4], [PY[0] + 13, 11, 266.4], { tone: "mid" }, { r: 3, steps: 5, bevel: 0.4 });
const PYF = UP(...PY, 266.4);
for (const deg of [58, 178, 298]) {
  const a = (deg * Math.PI) / 180;
  disc("pyra.level.screw", UP(PY[0] + 7 * Math.cos(a), 7 * Math.sin(a), 266.4), 0, 3, 1.2, { tone: "mid" });
}
turned("pyra.body", PYF, [[3, 9], [8, 9]], { tone: "hi" }, { inner: Ln(G.arcOf(PYF, 5, 9, P), { tone: "lo" }) });
turned("pyra.shade", PYF, [[8, 13], [9, 13.4], [10.2, 12], [11.6, 8]], { tone: "hi" }, { steps: 56 });
turned("pyra.seat", PYF, [[11.6, 7], [13, 7]], { tone: "mid" });
{
  const Rd = 6.4;
  const dome = [[13, Rd, 1], ...[0.3, 0.6, 0.9, 1.2, 1.45].map((t) => [13 + Rd * Math.sin(t), Rd * Math.cos(t), 1]), [13 + Rd, 0.05, 1]];
  const inner = `<path class="ws-eye" d="${G.circleOf(PYF, 13.4, 3, P, 32)}"/>` + Ln(G.circleOf(PYF, 13.2, 4.8, P, 36), { tone: "lo" });
  turned("pyra.dome", PYF, dome, { tone: "hi", lit: true }, { extra: inner, smooth: true });
}
disc("pyra.bubble", UP(PY[0] - 9.6, 7.8, 266.4), 0, 1.2, 2, { tone: "mid" }, { extra: `<path class="ws-eye" d="${k.ring(PY[0] - 9.4, 7.7, 0.8, 267.6, P, 16)}"/>` });

PART = "solar";
const TILT = (50 * Math.PI) / 180;
const N = [0, Math.sin(TILT), Math.cos(TILT)];
const UPS = [0, -Math.cos(TILT), Math.sin(TILT)];
const SA = [0, 0, 176];
const PC = add3([76, 0, SA[2]], mul3(N, 16));
const PF = G.frameOf(PC, N, [1, 0, 0], UPS);
disc("solar.arm", G.frameOf(SA, [1, 0, 0], [0, 1, 0], [0, 0, 1]), 6.5, 108, 2.6, { tone: "mid" });
for (const u of [-24, 24]) {
  prism("solar.bracket", PF, rect(u - 2.5, u + 2.5, -2, 2), -13.4, -6, { tone: "mid" });
}
prism("solar.rail", PF, rect(-34, 34, -2.4, 2.4), -6, -2.6, { tone: "mid" });
{
  const pt = (u, v, s = 0) => add3(add3(add3(PC, [u, 0, 0]), mul3(UPS, v)), mul3(N, s));
  const cells = [];
  const [cw, ch] = [10.9, 10.6];
  const thin = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const u = -34.2 + i * 11.5, v = -22.3 + j * 11.2;
    const c = 1.5;
    cells.push(path3([[u + c, v], [u + cw - c, v], [u + cw, v + c], [u + cw, v + ch - c], [u + cw - c, v + ch], [u + c, v + ch], [u, v + ch - c], [u, v + c]].map(([a, b]) => pt(a, b)), true));
    for (const q of [0.3, 0.7]) thin.push(path3([pt(u + cw * q, v), pt(u + cw * q, v + ch)]));
  }
  const frame = path3([pt(-35.6, -23.6), pt(35.6, -23.6), pt(35.6, 23.6), pt(-35.6, 23.6)], true);
  prism("solar.panel", PF, rect(-38, 38, -26, 26), -2.6, 0, { tone: "hi", crease: "lo" }, { extra: `<path class="ws-cell" d="${cells.join("")}"/><path class="ws-bus" d="${thin.join("")}"/>` + Ln(frame, { tone: "lo" }) });
}

PART = "rain";
const RG = [82, 30];
const RF = UP(...RG);
turned("rain.post", RF, [[0, 9], [2, 9], [2, 3], [30, 3]], { tone: "mid" }, { extra: Dots(G.dotsOf(RF, 2, 6.2, 4, P, { all: true, phase: 0.4 }), { size: 0.9, tone: "hi" }) });
disc("rain.base", RF, 30, 32.4, 16, { tone: "mid" }, { bevel: 0.5 });
{
  const C = sector(...RG, 14.6, 16, 1.3, 56);
  const s = record(A.extruded(C.ring, 32.4, 42, { name: "rain.shell" }));
  put("rain.shell", [...RG, 53], shellSvg(C, 32.4, 42, { tone: "hi" }), [s], { bias: -10 });
}
{
  const bk = (d) => add3([...RG, 0], mul3(D, d));
  prism("rain.bracket", G.frameOf(bk(-6.6), D, E, [0, 0, 1]), [[-7, 32.4], [7, 32.4], [3, 52], [-3, 52]], 0, 1.4, { tone: "mid" });
  prism("rain.reed", G.frameOf(bk(-5.2), D, E, [0, 0, 1]), rect(-3, 3, 33.4, 39), 0, 3, { tone: "mid" }, { extra: Dots([-1.4, 1.4].map((e) => at(add3(add3(bk(-2.2), mul3(E, e)), [0, 0, 36]))), { size: 0.8, tone: "hi" }) });
  disc("rain.pin", G.frameAlong(BUCKET_O, D), -5.2, -3.8, 1.3, { tone: "mid" });
  for (const e of [-7.6, 7.6]) {
    const c = add3(bk(0), mul3(E, e));
    turned("rain.stop", UP(c[0], c[1]), [[32.4, 2.4], [34, 2.4], [34, 1], [39.6, 1], [39.6, 1.6], [40.6, 1.6]], { tone: "mid" });
  }
}
PART = "bucket";
const TIP = 0.3;
put("bucket", BUCKET_O, `<g data-live="bucket">${PARTS.tipper(TIP)}</g>`, [record(A.prism(G.frameOf(BUCKET_O, D, add3(mul3(E, Math.cos(TIP)), [0, 0, Math.sin(TIP)]), add3(mul3(E, -Math.sin(TIP)), [0, 0, Math.cos(TIP)])), PARTS.KITE, -3.8, 3.8, { name: "bucket", owner: "bucket" })), record(A.disc(G.frameAlong(BUCKET_O, D), 3.8, 5, 1.3, { name: "bucket.pin", owner: "bucket" }))]);
PART = "funnel";
{
  const mouth = (z, r) => k.ring(...RG, r, z, P, 64);
  const inside = `<clipPath id="ws-mouth"><path d="${mouth(79, 14.4)}"/></clipPath><path class="ws-in0" d="${mouth(79, 14.4)}"/><g clip-path="url(#ws-mouth)"><path class="ws-in1" d="${mouth(75, 11.4)}"/><path class="ws-in2" d="${mouth(70, 7.6)}"/></g>` + Ln(mouth(79, 14.4), { tone: "lo" });
  turned("funnel", RF, [[56.6, 1.5], [60, 1.5], [73, 13.4], [74.4, 13.4], [74.4, 16.4], [79, 16.4]], { tone: "hi", crease: "lo" }, { extra: inside, inner: Ln(G.arcOf(RF, 76, 16.4, P), { tone: "faint" }) });
}

PART = "box";
const B = { x0: -40, x1: 40, y0: 12, y1: 38, z0: 78, z1: 152, t: 1.5 };
for (const z of [90, 136]) {
  box("box.clampbar", [-15, 4, z], [15, 6, z + 5], { tone: "mid" }, { r: 0.6 });
  for (const x of [-13, 13]) box("box.spacer", [x - 1.8, 6, z], [x + 1.8, 12, z + 5], { tone: "mid" });
}
box("box.back", [B.x0, B.y0, B.z0], [B.x1, B.y0 + B.t, B.z1], { tone: "hi" });
box("box.left", [B.x0, B.y0 + B.t, B.z0], [B.x0 + B.t, B.y1, B.z1], { tone: "hi" });
box("box.floor", [B.x0 + B.t, B.y0 + B.t, B.z0], [B.x1, B.y1, B.z0 + B.t], { tone: "hi" });
const YC = 20;
prism("box.right", G.frameOf([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]), [[13.5, 79.5], [38, 79.5], [38, 86], [YC, 86], [YC, 150.5], [13.5, 150.5]], B.x1 - B.t, B.x1, { tone: "hi" }, { extra: cutFace([[38.5, YC, 86], [40, YC, 86], [40, YC, 150.5], [38.5, YC, 150.5]]) + cutFace([[38.5, YC, 86], [40, YC, 86], [40, 38, 86], [38.5, 38, 86]]) });
box("box.lip", [B.x0 + B.t, B.y1 - B.t, 79.5], [B.x1 - B.t, B.y1, 84], { tone: "hi" }, { r: 0.05, extra: cutFace([[-38.5, 36.5, 84], [38.5, 36.5, 84], [38.5, 38, 84], [-38.5, 38, 84]]) });
box("box.top", [B.x0 + B.t, B.y0 + B.t, B.z1 - B.t], [B.x1, YC, B.z1], { tone: "hi" }, { r: 0.05, extra: cutFace([[-38.5, YC, 150.5], [40, YC, 150.5], [40, YC, 152], [-38.5, YC, 152]]) });
const YP = 14.7;
box("box.panel", [-37, 13.5, 81], [37, YP, 149], { tone: "mid" }, { extra: Dots([[-35, 147], [35, 147], [-35, 83], [35, 83]].map(([x, z]) => at([x, YP, z])), { size: 0.9, tone: "mid" }) });
const TX = (i) => -35 + i * 5.92 + 2.75;
const GX = { shield: TX(6), anemo: TX(7), vane: TX(8), pyra: TX(9), solar: TX(10), rain: TX(11) };
for (const x of [TX(7), TX(9), GX.rain]) {
  disc("box.gland", UP(x, 24), 73.6, 78, 2.3, { tone: "mid" }, { steps: 6 });
  disc("box.glandnut", UP(x, 24), 79.5, 81, 2.2, { tone: "mid" }, { steps: 6 });
}
box("box.inlet", [0.5, YP, 84], [30, 24, 90], { tone: "mid" }, { r: 0.6, extra: Dots([2.4, 28.1].map((x) => at([x, 24, 87])), { size: 0.9, tone: "hi" }) + Ln(k.pathOf([[5, 85.6], [25.5, 85.6], [25.5, 88.4], [5, 88.4]].map(([x, z]) => at([x, 24, z])), true), { tone: "lo" }) });

PART = "wires";
const TB = { z0: 100, z1: 109, y0: 16, y1: 26 };
box("wires.dinrail", [-35, YP, 102.5], [36, TB.y0, 106.5], { tone: "lo" });
for (let i = 0; i < 12; i++) {
  const x = -35 + i * 5.92;
  box("wires.terminal", [x, TB.y0, TB.z0], [x + 5.5, TB.y1, TB.z1], { tone: "hi" }, { r: 0.3, extra: `<path class="ws-mouth" d="${path3([[x + 1.2, TB.y1, 101.4], [x + 4.3, TB.y1, 101.4], [x + 4.3, TB.y1, 104], [x + 1.2, TB.y1, 104]], true)}"/>` + Dots([at([x + 2.75, TB.y1, 106.6])], { size: 1.1, tone: "hi" }) });
}

PART = "mcu";
{
  const [x0, x1, z0, z1] = [-35, 2, 118, 143.6];
  for (const x of [x0 + 2.5, x1 - 2.5]) for (const z of [z0 + 2.5, z1 - 2.5]) disc("mcu.standoff", G.frameAlong([x, YP, z], [0, 1, 0]), 0, 2.3, 1.1, { tone: "mid" });
  const Y = 18.2;
  const pads = [];
  for (let i = 0; i < 16; i++) pads.push(at([x0 + 3.4 + i * 1.95, Y, z0 + 5.6]));
  const face = (a) => a.map(([x, z]) => [x, Y, z]);
  const traces = Ln([[[-28, 128], [-28, 125], [-24, 123.6]], [[-24, 128], [-24, 126], [-20.1, 123.6]], [[-14, 128.6], [-7.6, 128.6]], [[-14, 133.6], [-11, 133.6], [-11, 134.6]]].map((t) => path3(face(t))).join(""), { tone: "lo", free: true });
  box("mcu.board", [x0, 17, z0], [x1, Y, z1], { tone: "hi", lit: true }, { extra: traces + Dots(pads, { size: 0.7, tone: "mid" }) + Dots([[x0 + 2.5, z1 - 2.5], [x1 - 2.5, z1 - 2.5]].map(([x, z]) => at([x, Y, z])), { size: 1, tone: "hi" }) });
  box("mcu.chip", [-30, Y, 127.6], [-14, Y + 1.8, 140], { tone: "hi", lit: true }, { extra: Dots([at([-28, Y + 1.8, 138])], { size: 0.8, tone: "hi" }) + Ln(path3([[-26, 134.5], [-18, 134.5]].map(([x, z]) => [x, Y + 1.8, z])) + path3([[-26, 132], [-20, 132]].map(([x, z]) => [x, Y + 1.8, z])), { tone: "mid", free: true }) });
  box("mcu.radio", [-11, Y, 134.6], [0, Y + 2.2, 142.4], { tone: "mid" }, { extra: Ln(path3([[-10, 135.6], [-1, 135.6], [-1, 141.4], [-10, 141.4]].map(([x, z]) => [x, Y + 2.2, z]), true), { tone: "lo" }) });
  box("mcu.sd", [-9.6, Y, 124], [-1, Y + 1.4, 132.6], { tone: "mid" }, { inner: Ln(k.sideSeam({ x: -9.6, y: Y, w: 8.6, d: 1.4, r: 0.4 }, 130.4, P, 2), { tone: "lo" }) });
  box("mcu.header", [x0 + 2, Y, z0 + 0.4], [x1 - 2, Y + 3, z0 + 3.6], { tone: "mid" }, { extra: Dots(Array.from({ length: 14 }, (_, i) => at([x0 + 4.4 + i * 2.18, Y + 3, z0 + 2])), { size: 0.7, tone: "hi" }) });
  put("mcu.led", [-32.4, Y + 0.4, 131], `<circle class="ws-led" data-live="led" cx="${f2(at([-32.4, Y + 0.6, 131])[0])}" cy="${f2(at([-32.4, Y + 0.6, 131])[1])}" r="1.9"/>`, [record(A.ball([-32.4, Y + 0.6, 131], 0.95, { name: "mcu.led", owner: "mcu.board" }))], { bias: 1 });
}
PART = "charge";
{
  const [x0, x1, z0, z1, Y] = [8, 36, 119, 146, 23];
  const q = (x, z, y = Y) => [x, y, z];
  const fins = Ln(Array.from({ length: 5 }, (_, i) => k.sideSeam({ x: x0, y: YP, w: x1 - x0, d: Y - YP, r: 1 }, z1 - 1.8 - i * 1.4, P, 3)).join(""), { tone: "lo" });
  const lcd = `<path class="ws-lcd" d="${path3([q(12, 128.4), q(32, 128.4), q(32, 136.6), q(12, 136.6)], true)}"/>`;
  const m = at(q(14, 130)), mx = at(q(15, 130)), mz = at(q(14, 129));
  const lcdText = `<g transform="matrix(${[mx[0] - m[0], mx[1] - m[1], mz[0] - m[0], mz[1] - m[1], ...m].map((v) => v.toFixed(3)).join(" ")})"><text class="ws-lcdtext" data-live="lcd" x="0" y="0">${M.hu(M.panelW(M.WEATHER[0].G), 1)} W</text></g>`;
  box("charge.case", [x0, YP, z0], [x1, Y, z1], { tone: "hi", lit: true }, { r: 1, steps: 3, bevel: 0.4, inner: fins, extra: lcd + lcdText + Dots([12, 16, 20, 24, 28, 32].map((x) => at(q(x, 122.4))), { size: 1.2, tone: "hi" }) });
}
PART = "batt";
{
  const plan = { x: -36, y: 15.4, w: 32, d: 19, r: 1 };
  const face = (x, z) => [x, 34.4, z];
  box("batt.tray", [-37, 14.7, 79.5], [-3, 35.4, 81], { tone: "mid" });
  box("batt.case", [plan.x, plan.y, 81], [plan.x + plan.w, plan.y + plan.d, 95.4], { tone: "hi", lit: true }, { r: 1, steps: 3, bevel: 0.4, inner: Ln(k.sideSeam(plan, 92.4, P, 3), { tone: "lo" }), extra: Ln(path3([face(-32, 85), face(-8, 85), face(-8, 91), face(-32, 91)], true), { tone: "lo" }) });
  const c = at([-31, 34.4, 86.4]), cx = at([-30, 34.4, 86.4]), cz = at([-31, 34.4, 85.4]);
  R.items[R.items.length - 1].svg += `<g transform="matrix(${[cx[0] - c[0], cx[1] - c[1], cz[0] - c[0], cz[1] - c[1], ...c].map((v) => v.toFixed(3)).join(" ")})"><text class="ws-print" x="0" y="0">12 V · 7 Ah</text></g>`;
  for (const [x, y] of [[-12, 28], [-28, 31]]) turned("batt.post", UP(x, y, 95.4), [[0, 2.2], [1, 2.2], [1, 1.3], [3, 1.3]], { tone: "mid" });
}

PART = "wires";
cable("lead.plus", [[-12, 28, 98.4], [-12, 28, 114.6], [12, 28, 114.6], [12, 19, 114.6], [12, 19, 119]], 0.75, { bend: 2.2, wire: "plus" });
cable("lead.minus", [[-28, 31, 98.4], [-28, 31, 114.6], [17, 31, 114.6], [17, 19, 114.6], [17, 19, 119]], 0.75, { bend: 2.2 });
for (const x of [TX(9), TX(10)]) cable("lead.panel", [[x, 21, TB.z1], [x, 21, 119]], 0.6);
for (const x of [1, 2, 3, 4].map(TX)) cable("lead.signal", [[x, 20.4, TB.z1], [x, 20.4, 118.4]], 0.45);
for (const [name, x] of Object.entries(GX)) cable(`tail.${name}`, name === "rain" ? [[x, 24, 81], [x, 24, TB.z0]] : [[x, 20.5, 90], [x, 20.5, TB.z0]], 0.6);

const LANE = { shield: -6, anemo: -3, vane: 0, pyra: 3, solar: 6 };
const down = (name) => [[LANE[name], 8, 112], [LANE[name], B.y0, 112]];
const [sx, sy] = [SH[0] + 20, 0];
PART = "wires";
disc("wires.plug", UP(-56, 0), 199.5 - 3, 199.5, 1.7, { tone: "mid" });
cable("cable.shield", [[-56, 0, 196.5], [-56, 0, 190], [-56, 8, 190], [-6, 8, 190], ...down("shield")], 0.6, { bend: 3 });
cable("cable.anemo", [[-ARM_X, 3.4, 329], [-ARM_X, 8, 329], [-ARM_X + 7, 8, 326], [-ARM_X + 7, 8, 311], [-3, 8, 311], ...down("anemo")], 0.6, { bend: 3 });
cable("cable.vane", [[ARM_X, 3.4, 329], [ARM_X, 8, 329], [ARM_X - 7, 8, 326], [ARM_X - 7, 8, 311], [0, 8, 311], ...down("vane")], 0.6, { bend: 3 });
cable("cable.pyra", [[PY[0] - 9, 0, 271.6], [PY[0] - 17, 0, 271.6], [PY[0] - 17, 8, 271.6], [PY[0] - 17, 8, 254], [3, 8, 254], ...down("pyra")], 0.6, { bend: 3 });
cable("cable.solar", [add3(add3(add3(PC, [-14, 0, 0]), mul3(UPS, -13)), mul3(N, -2.6)), add3(add3(add3(PC, [-14, 0, 0]), mul3(UPS, -13)), mul3(N, -12)), [50, 8, 166], [6, 8, 166], ...down("solar")], 0.8, { bend: 3 });
cable("cable.rain", [[73, 24, 30], [73, 24, 4], [GX.rain, 24, 4], [GX.rain, 24, 73.6]], 1.2, { bend: 5, rings: { pitch: 1.6, fade: [0.1, 0.55] } });
for (const z of [230, 290]) box("wires.comb", [-8, 3.8, z], [8, 6.9, z + 3], { tone: "mid" }, { r: 0.5 });

PART = "antenna";
const AX = -29;
{
  const F = UP(AX, 17, 152);
  disc("antenna.nut", F, 0, 1.6, 2.7, { tone: "mid" }, { steps: 6 });
  turned("antenna.whip", F, [[1.6, 1.9], [8, 1.9], [8, 1.35], [33, 1], [34, 0.4]], { tone: "hi", lit: true }, { inner: [Ln(G.arcOf(F, 5, 1.9, P), { tone: "lo" })] });
  disc("antenna.socket", UP(AX, 18.2), 148.6, 150.5, 1.5, { tone: "mid" });
  cable("antenna.coax", [[-5.5, 19.3, 142.4], [-5.5, 19.3, 145.6], [AX, 18.2, 145.6], [AX, 18.2, 148.6]], 0.5, { bend: 1.6 });
}

A.settle(R, P);
R.items.sort((a, b) => a.key - b.key);
const rainSlot = Math.max(R.items.findIndex((i) => i.name === "funnel"), R.items.findIndex((i) => i.name === "bucket"));
const art = R.items.map((item, i) => `<g class="it" data-part="${item.part}"${item.wire ? ` data-wire="${item.wire}"` : ""}${item.attrs ?? ""}>${item.svg}</g>${i === rainSlot ? `<g data-live="rain" class="ws-rain"></g>` : ""}`).join("");

const labels = LABELS.map((l) => {
  const t = at(l.at);
  const left = l.side === "L";
  const x = left ? 168 : W - 168;
  const knee = left ? 184 : W - 184;
  const pin = left ? 153 : W - 153;
  const tx = left ? 136 : W - 136;
  const lines = l.name.map((s, i) => `<tspan x="${tx}" dy="${i ? 13 : 0}">${s}</tspan>`).join("");
  return `<g class="ws-label" data-pick="${l.id}" role="button" aria-label="${l.no} ${l.name.join(" ")}"><title>${l.no} · ${l.name.join(" ")}</title><path class="ws-hit" d="M${left ? 0 : W} ${l.y - 13}H${x}V${l.y + 13}H${left ? 0 : W}Z"/><path class="ws-lead" d="M${x} ${l.y}H${knee}L${f2(t[0])} ${f2(t[1])}"/><circle class="ws-tip" cx="${f2(t[0])}" cy="${f2(t[1])}" r="2.4"/><circle class="ws-pin" cx="${pin}" cy="${l.y}" r="12.5"/><text class="ws-no" x="${pin}" y="${l.y + 3.8}">${l.no}</text><text class="ws-name" text-anchor="${left ? "end" : "start"}" x="${tx}" y="${l.y + 4 - (l.name.length - 1) * 6.5}">${lines}</text></g>`;
}).join("");

const LABEL_TEXT = "Autonóm meteorológiai állomás izometrikus metszeti rajza: háromlábú alumínium árboc, a tetején csészés szélsebesség-mérő és szélkakas, bal oldalt felnyitott sugárzásvédő árnyékoló három szenzorral, jobb oldalt piranométer, döntött napelem és felnyitott billenőkanalas csapadékmérő, középen metszetben az adatgyűjtő doboz.";
const CSS = readFileSync(join(HERE, "weather-station.css"), "utf8");
const inner = [...back.map((s) => s), art, `<g class="ws-labels">${labels}</g>`];
const svg = k.figureSvg({ width: W, height: H, label: LABEL_TEXT, body: inner });

const strip = (path) => readFileSync(join(HERE, path), "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "");
const names = "viewOf, scaleOf, frameAlong, frameOf, disc, solidOf, prismOf, circleOf, arcOf, dot3, add3, sub3, mul3, unit3, cross3";
const DATA = { P, at3: { anemo: ANEMO, vane: VANE, bucket: { o: BUCKET_O, e: E, d: D } }, tip: TIP, rg: RG, rotorAt, routes: ["cable.shield", "cable.anemo", "cable.vane", "cable.pyra", "cable.rain"] };
const script = kitScript() + `const G = (() => {${strip("../../kit/lathe.mjs")}\nreturn { ${names} };})();\n` + strip("parts.mjs") + strip("model.mjs") + strip("live.js").replace("__DATA__", JSON.stringify(DATA));

const rows = LEGEND.map((g) => `<section class="ws-row" data-pick="${g.id}" tabindex="0" role="button"><h3><b>${g.no}</b>${g.name}<output data-value="${g.id}"></output></h3><p>${g.text}</p>${g.sub ? `<ul>${g.sub.map((s) => `<li data-pick="${s.id}" tabindex="0" role="button"><b>${s.no}</b><span><strong>${s.name}</strong> ${s.text} <output data-value="${s.id}"></output></span></li>`).join("")}</ul>` : ""}</section>`).join("");
const chips = M.WEATHER.map((w, i) => `<button type="button" data-weather="${i}" aria-pressed="${i === 0}">${w.name}</button>`).join("");
const PDF = "meteo-allomas-reszletes-a4.pdf";
const plate = k.plateHtml({
  fig: "1. ábra",
  title: "Autonóm meteorológiai állomás",
  hint: "Mutass egy alkatrészre",
  readout: " ",
  keys: [
    { mark: "lit", label: "Szenzor vagy kiemelt alkatrész" },
    { mark: "raised", label: "Tartószerkezet" },
    { mark: "edge", label: "Jelkábel az adatgyűjtőhöz" },
  ],
  caption: `A sötét élek a metszett falakat jelölik. Szemléltető értékek, nem mért adatok. A csészék forgása tízszeresen lassított, a csapadékmérőé tízszeresen gyorsított.`,
  body: `${existsSync(join(HERE, PDF)) ? pdfButton(PDF, "Nyomtatható PDF megnyitása") : ""}<div class="iso-stage ws-stage" tabindex="0" role="group" aria-label="Meteorológiai állomás. A nyilakkal lépkedhetsz az alkatrészek között, 1, 2, 3: időjárás, Esc: kijelölés törlése.">${svg}</div><div class="ws-chips" role="group" aria-label="Időjárás">${chips}</div>`,
});
const body = `<style>${CSS}</style>${plate}<div class="ws-legend">${rows}</div>`;
const html = k.pageHtml({ title: "Autonóm meteorológiai állomás", theme: THEME, body, script, width: 980 }).replace('<html lang="en">', '<html lang="hu">');
const file = THEME === "light" ? "meteo-allomas.html" : "meteo-allomas-sotet.html";
writeFileSync(join(HERE, file), html);
if (THEME === "light") writeFileSync(join(HERE, "meteo-allomas.svg"), k.figureSvg({ width: W, height: H, label: LABEL_TEXT, standalone: "light", body: [`<style>${CSS}</style><rect width="${W}" height="${H}" fill="#fbfbfa"/>`, ...inner] }));
console.log("wrote", file, `${(html.length / 1024).toFixed(0)} KB`, `${R.items.length} items`, `scale ${KS.toFixed(3)}`);
A.auditOrExit(R, P, { crowd: [["cable.vane", "mast.tube"], ["cable.pyra", "mast.tube"], ["cable.solar", "mast.tube"], ["cable.anemo", "mast.tube"], ["lead.signal", "lead.minus"], ["lead.signal", "lead.plus"]] });
