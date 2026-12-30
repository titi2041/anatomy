import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import * as G from "../../kit/lathe.mjs";
import * as A from "../../kit/audit.mjs";
import { tubePieces, tubeSvg } from "../../kit/tube.mjs";
import { kitScript } from "../../scripts/inline-kit.mjs";
import { prismPaths } from "./lib.mjs";
import { makeParts } from "./parts.mjs";
import { UNITS, PHASES } from "./content.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const THEME = process.argv.includes("--light") ? "light" : "dark";
const W = 1400;
const H = 760;
const PLATE = { x: 0, y: 0, w: 1280, d: 300, r: 16 };
const PT = 32;
const YA = 184;
const P = k.fitProjection([...k.boxCorners(PLATE, -PT, 0), [990, 120, 236], [262, 18, 230]], W, H, { pad: 26, azimuth: 62, elevation: 30 });
const V = G.viewOf(P);
const KS = G.scaleOf(P);
const at = (p) => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const Dt = (points, style) => k.dotsSvg(points, style);
const r1 = (v) => Math.round(v * 10) / 10;
const poly = (points, closed = true) => k.pathOf(points.map(at), closed);
const seg = (a, b) => k.segment(a, b, P);
const mid3 = (...ps) => ps[0].map((_, i) => ps.reduce((s, p) => s + p[i], 0) / ps.length);
const byDepth = (points) => [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

const R = A.recorder(P);
const ITEMS = [];
function put(name, kind, unit, ref, svg, shapes, { bias = 0, raw = false } = {}) {
  const item = R.put({ name, at: ref, bias, svg, shapes: shapes.map((s) => R.solid(s)), piece: "plant", kind, unit, raw });
  ITEMS.push(item ?? R.items[R.items.length - 1]);
}
const wrap = (kind, unit, svg) => `<g class="it k-${kind}"${unit ? ` data-u="${unit}"` : ""}>${svg}</g>`;

function box(name, kind, unit, [x0, y0, z0], [x1, y1, z1], style = {}, { r = 0.6, steps = 2, bevel = 0, extra = "", inner = "", bias = 0 } = {}) {
  const plan = { x: x0, y: y0, w: x1 - x0, d: y1 - y0, r };
  put(name, kind, unit, mid3([x0, y0, z0], [x1, y1, z1]), S(k.slabOf(plan, z0, z1 - z0, P, steps, bevel), { tone: "mid", ...style, inner }) + extra, [A.slab(plan, z0, z1 - z0, { name }, steps)], { bias });
}
const YF = G.frameOf([0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
const XF = G.frameOf([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
const cen = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
function wall(name, kind, unit, pts, y0, y1, style = {}, { extra = "", inner = "", bias = 0, smooth } = {}) {
  const [x, z] = cen(pts);
  put(name, kind, unit, [x, (y0 + y1) / 2, z], S(prismPaths(YF, pts, y0, y1, P, { smooth }), { tone: "mid", ...style, inner }) + extra, [A.prism(YF, pts, y0, y1, { name })], { bias });
}
function rail(name, kind, unit, pts, x0, x1, style = {}, { extra = "", inner = "", bias = 0 } = {}) {
  const [y, z] = cen(pts);
  put(name, kind, unit, [(x0 + x1) / 2, y, z], S(prismPaths(XF, pts, x0, x1, P), { tone: "mid", ...style, inner }) + extra, [A.prism(XF, pts, x0, x1, { name })], { bias });
}
function turned(name, kind, unit, F, profile, style = {}, { extra = "", inner = "", bias = 0, steps } = {}) {
  const m = (profile[0][0] + profile[profile.length - 1][0]) / 2;
  put(name, kind, unit, G.add3(F.o, G.mul3(F.a, m)), S(G.solidOf(profile, F, P, steps ? { steps } : {}), { tone: "mid", ...style, inner }) + extra, [A.solid(F, profile, { name })], { bias });
}
const up = (x, y, z) => G.frameOf([x, y, z], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
function tube(name, kind, unit, points, r, { tone = "mid", bend = 6, maxLength = 40, bias = 0, rings } = {}) {
  const route = points.length > 2 ? G.fillet(points, bend, 8) : points;
  tubePieces(route, r, P, { maxLength, spacing: Math.max(1, typeof r === "number" ? r * 0.8 : 3), ...(rings ? { rings } : {}) }).forEach((piece, i) =>
    put(`${name}:${i}`, kind, unit, piece.mid, tubeSvg(piece, { tone }), [A.tube(piece.points, piece.radii, { name })], { bias }),
  );
  return route;
}
const wave = (x, p, a = 1) => a * (Math.sin(x * 0.043 + p) + 0.6 * Math.sin(x * 0.091 + p * 2.3));

const WL = 198;
const TW = 66;
const BANK = 80;
const CREST = 214;
const Y0 = 18;
const Y1 = 282;

const base = [];
base.push(`<path class="iso-halo" d="${k.haloOf(PLATE, -PT, PT, P)}"/>`);
base.push(S(k.slabOf(PLATE, -PT, PT, P, 10, 2), { tone: "hi", inner: L(k.sideSeam(PLATE, -4.5, P, 10) + k.sideSeam(PLATE, -PT + 3.5, P, 10), { tone: "faint" }) }));
base.push(L(k.planOutline(k.insetPlan(PLATE, 6), 0, P), { tone: "faint" }));
const screws = k.corners(PLATE, 11);
base.push(L(screws.map(([x, y]) => k.ring(x, y, 4, 0, P, 24)).join(""), { tone: "mid" }));
base.push(L(screws.map(([x, y]) => k.lineOnTop([x - 2.2, y - 1.2], [x + 2.2, y + 1.2], 0, P)).join(""), { tone: "hi", free: true }));
const WINDOWS = [
  { id: "felviz", text: "Felvíz", x: 92, w: 62, phase: [1] },
  { id: "nyomocso", text: "Nyomócső", x: 356, w: 74, phase: [2] },
  { id: "turbina", text: "Turbina", x: 540, w: 66, phase: [3] },
  { id: "alviz", text: "Alvíz", x: 652, w: 54, phase: [4] },
  { id: "kv15", text: "15 kV", x: 742, w: 54, phase: [5] },
  { id: "fel", text: "15→400 kV", x: 834, w: 88, phase: [6] },
  { id: "kv400", text: "400 kV", x: 1030, w: 62, phase: [6] },
];
{
  const m = k.sideMatrix([0, PLATE.d], 0, P, "left");
  base.push(`<g transform="${m}">`);
  for (const w of WINDOWS) {
    base.push(`<g class="win" data-win="${w.id}" data-phase="${w.phase.join(" ")}"><rect class="win-lip" x="${w.x - 2}" y="7" width="${w.w + 4}" height="21" rx="2.4"/><rect class="win-glass" x="${w.x}" y="9" width="${w.w}" height="17" rx="1.4"/><path class="win-shade" d="M${w.x} 26V9H${w.x + w.w}"/><text x="${w.x + w.w / 2}" y="21.6" text-anchor="middle">${w.text}</text></g>`);
  }
  base.push("</g>");
}

const flat = (y0, y1, n, f) => Array.from({ length: n + 1 }, (_, i) => {
  const y = y0 + ((y1 - y0) * i) / n;
  return [f(y), y];
});
const LAYERS = [
  [0, 26, () => 262],
  [26, 14, (y) => 232 + wave(y * 2, 0.4, 4)],
  [40, 14, (y) => 190 + wave(y * 2, 1.2, 5)],
  [54, 14, (y) => 158 + wave(y * 2, 2, 5)],
  [68, 16, (y) => 134 + wave(y * 2, 2.6, 4.5)],
  [84, 16, (y) => 114 + wave(y * 2, 3.3, 4.5)],
  [100, 18, (y) => 98 + wave(y * 2, 4.1, 4)],
  [118, 18, (y) => 84 + wave(y * 2, 4.8, 4)],
  [136, 18, (y) => 72 + wave(y * 2, 5.4, 3.5)],
  [154, 18, (y) => 62 + wave(y * 2, 6.1, 3)],
  [172, 18, (y) => 53 + wave(y * 2, 6.6, 3)],
  [190, 16, (y) => 45 + wave(y * 2, 7.2, 2.5)],
];
for (const [ya, yb, kind] of [[Y0, YA, "body"], [YA, Y1, "shell"]]) {
  LAYERS.forEach(([z, h, f], i) => {
    const edge = i ? flat(ya, yb, 14, f) : [[262, ya], [262, yb]];
    const ring = [[Y0, ya], ...edge, [Y0, yb]];
    put(`bed.${kind}.${i}`, kind, "tarozo", mid3([Y0, ya, z], [f((ya + yb) / 2), yb, z + h]), S(k.extrude(ring, z, h, P, { convex: false }), { tone: i ? "lo" : "mid" }), [A.extruded(ring, z, h, { name: `bed.${i}` })]);
  });
}
const shoreAt = (y, z) => {
  const i = LAYERS.findIndex(([z0, h]) => z < z0 + h);
  return LAYERS[Math.max(0, i)][2](y);
};
function waterFace(y, x0, x1, zTop, floor, { lines = 7, id = "" } = {}) {
  const top = [];
  for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 40) top.push([x, y, zTop]);
  const pts = [...top, ...floor.map(([x, z]) => [x, y, z])];
  let layers = "";
  for (let i = 1; i <= lines; i++) {
    const z = zTop - 4 - 2.4 * i ** 1.75;
    const run = [];
    for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 60) {
      const under = floorAt(floor, x);
      if (z > under + 0.5) run.push([x, y, z + wave(x * 1.6, i * 1.7, 0.75)]);
    }
    if (run.length > 3) layers += poly(run, false);
  }
  return `<path class="w-face" d="${poly(pts)}"/><path class="w-line" d="${layers}"/><path class="w-rim" d="${poly(top, false)}"/><path class="w-edge" d="${poly(pts)}"/>${id}`;
}
function floorAt(floor, x) {
  const pts = [...floor].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [xa, za] = pts[i - 1];
    const [xb, zb] = pts[i];
    return xb === xa ? Math.max(za, zb) : za + ((zb - za) * (x - xa)) / (xb - xa);
  }
  return pts[pts.length - 1][1];
}
const stepped = (y) => {
  const out = [[262, 26]];
  for (let i = 1; i < LAYERS.length; i++) {
    const [z, h, f] = LAYERS[i];
    if (z >= WL) break;
    out.push([f(y), z], [f(y), Math.min(WL, z + h)]);
  }
  return out;
};
const lakeTop = (ya, yb) => [...flat(ya, yb, 14, () => 262).map(([x, y]) => [x, y, WL]), ...flat(ya, yb, 14, LAYERS[11][2]).reverse().map(([x, y]) => [x, y, WL])];
const lakeShape = (ya, yb, name) => A.prism(YF, [[262, 26], [200, 44], [100, 104], [48, WL], [262, WL]], ya, yb, { name });
put("lake.back", "body", "tarozo", [160, 90, 150], `<path class="w-top" d="${poly(lakeTop(Y0, YA))}"/>`, [lakeShape(Y0, YA, "lake.back")], { bias: 1 });
put("lake.cut", "cut", "tarozo", [160, YA, 120], waterFace(YA, LAYERS[11][2](YA), 262, WL, stepped(YA)), [A.prism(YF, [[262, 26], [200, 44], [100, 104], [48, WL], [262, WL]], YA - 0.2, YA, { name: "lake.cut" })], { bias: 3 });
put("lake.front", "shell", "tarozo", [160, 230, 150], `<path class="w-top" d="${poly(lakeTop(YA, Y1))}"/>${waterFace(Y1, LAYERS[11][2](Y1), 262, WL, stepped(Y1))}`, [lakeShape(YA, Y1, "lake.front")], { bias: 2 });

const DAM = [[262, 0], [452, 0], [452, 14], [290, CREST], [262, CREST]];
const damX = (z) => 290 + ((CREST - z) * (452 - 290)) / (CREST - 14);
const liftZ = [38, 62, 86, 110, 134, 158, 182, 204];
const faceLifts = (y0, y1, from = 0) => L(liftZ.filter((z) => z >= from).map((z) => seg([damX(z), y0, z], [damX(z), y1, z])).join(""), { tone: "faint" });
const sideLifts = (y) => L(liftZ.map((z) => seg([262, y, z], [damX(z), y, z])).join(""), { tone: "faint" });
const contour = (y0, y1) => L(Array.from({ length: Math.floor((y1 - y0 - 1) / 26) }, (_, i) => y0 + 26 * (i + 1)).map((y) => seg([452, y, 14], [290, y, CREST])).join(""), { tone: "faint" });
wall("dam.body", "body", "gat", DAM, 112, YA, { tone: "hi" }, { inner: faceLifts(112, YA) + contour(112, YA) });
wall("dam.shell", "shell", "gat", DAM, YA, Y1, { tone: "hi" }, { inner: faceLifts(YA, Y1) + contour(YA, Y1) + sideLifts(Y1) });
for (const [ya, yb, kind] of [[112, YA, "body"], [YA, Y1, "shell"]]) {
  box(`dam.road.${kind}`, kind, "gat", [259, ya, CREST], [293, yb, CREST + 2.4], { tone: "mid" }, { r: 0, extra: L(seg([267, ya, CREST + 2.4], [267, yb, CREST + 2.4]) + seg([285, ya, CREST + 2.4], [285, yb, CREST + 2.4]), { tone: "faint" }) });
  for (const x of [260.4, 291.6]) {
    const posts = [];
    for (let y = ya + 3; y < yb; y += 9.7) posts.push(seg([x, y, CREST + 2.4], [x, y, CREST + 9]));
    put(`dam.rail.${kind}`, kind, "gat", [x, (ya + yb) / 2, CREST + 6], L(posts.join("") + seg([x, ya, CREST + 9], [x, yb, CREST + 9]) + seg([x, ya, CREST + 5.8], [x, yb, CREST + 5.8]), { tone: "mid", free: true }), [A.box([x - 0.3, ya, CREST + 2.4], [x + 0.3, yb, CREST + 9], { name: "dam.rail" })]);
  }
}
const PIPE_PTS = [[262, YA, 130], [322, YA, 130], [486, YA, BANK], [588, YA, BANK]];
const PIPE = G.fillet(PIPE_PTS, 46, 14);
const PIPE_L = G.pathLength(PIPE);
const pipeR = (s) => 18.5 - 5.5 * Math.min(1, Math.max(0, (s - 30) / (PIPE_L - 130)));
function pipeAt(s) {
  const c = G.pointAlong(PIPE, s);
  const t = G.tangentAlong(PIPE, s);
  return { c, t, n: [-t[2], 0, t[0]], r: pipeR(s) };
}
const sOfX = (x) => {
  let lo = 0;
  let hi = PIPE_L;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (G.pointAlong(PIPE, m)[0] < x) lo = m;
    else hi = m;
  }
  return lo;
};
function around(s, phi, r) {
  const { c, n } = pipeAt(s);
  return [c[0] + n[0] * r * Math.cos(phi), c[1] - r * Math.sin(phi), c[2] + n[2] * r * Math.cos(phi)];
}
const RIBS = [];
for (let x = 384; x < 500; x += 17) RIBS.push(sOfX(x));
function halfPipe(s0, s1) {
  const N = 48;
  const ss = Array.from({ length: N + 1 }, (_, i) => s0 + ((s1 - s0) * i) / N);
  const line = (phi, dr) => ss.map((s) => around(s, phi, pipeR(s) + dr));
  const back = (l) => [...l].reverse();
  const band = (p0, d0, p1, d1) => poly([...line(p0, d0), ...back(line(p1, d1))]);
  const deg = Math.PI / 180;
  let out = `<path class="iso-fill" d="${band(0, 2.2, 36 * deg, 2.2)}"/><path class="iso-shade" data-shade="3" d="${band(0, 2.2, 36 * deg, 2.2)}"/>`;
  out += L(poly(line(36 * deg, 2.2), false), { tone: "mid" });
  out += L(RIBS.filter((s) => s > s0 && s < s1).map((s) => poly(Array.from({ length: 7 }, (_, i) => around(s, (i * 6) * deg, pipeR(s) + 4.6)), false)).join(""), { tone: "mid", free: true });
  out += `<path class="bore" d="${band(0, 0, Math.PI, 0)}"/>`;
  out += `<path class="bore-lit" d="${band(120 * deg, 0, 165 * deg, 0)}"/>`;
  out += L([70, 100, 135].map((a) => poly(line(a * deg, 0), false)).join(""), { tone: "faint" });
  out += L(ss.filter((_, i) => i && i < N && i % 6 === 0).map((s) => poly(Array.from({ length: 13 }, (_, i) => around(s, ((44 + 136 * (i / 12)) * deg), pipeR(s))), false)).join(""), { tone: "lo" });
  out += `<path class="w-fill" d="${band(0, 0, Math.PI, 0)}"/>`;
  out += `<path class="cutface" d="${band(0, 2.2, 0, 0)}${band(Math.PI, 0, Math.PI, 2.2)}"/>`;
  out += `<path class="cutface" d="${RIBS.filter((s) => s > s0 && s < s1).flatMap((s) => [0, Math.PI].map((phi) => poly([around(s - 1, phi, pipeR(s) + 2.2), around(s + 1, phi, pipeR(s) + 2.2), around(s + 1, phi, pipeR(s) + 6), around(s - 1, phi, pipeR(s) + 6)]))).join("")}"/>`;
  return out;
}
const pipeTubeShape = (s0, s1, name) => {
  const pts = [];
  const radii = [];
  for (let s = s0; s <= s1; s += 6) {
    pts.push(G.pointAlong(PIPE, s));
    radii.push(pipeR(s) + 2);
  }
  return A.tube(pts, radii, { name });
};
{
  const cutDam = [[262, 0], [452, 0], [452, 14], [290, CREST], [262, CREST]];
  const grain = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (grain.length < 150) {
    const z = 6 + rnd() * 202;
    const x = 266 + rnd() * (damX(z) - 272);
    const s = sOfX(x);
    const { c } = pipeAt(s);
    if (Math.abs(z - c[2]) < 27) continue;
    if (x < 300 && z > 104) continue;
    if (Math.hypot(x - 296, z - 48) < 16) continue;
    grain.push(at([x, YA, z]));
  }
  const gal = [];
  for (let i = 0; i <= 14; i++) gal.push([296 + 8 * Math.cos((Math.PI * i) / 14), YA, 50 + 8 * Math.sin((Math.PI * i) / 14)]);
  gal.push([288, YA, 38], [304, YA, 38]);
  const galB = gal.map(([x, y, z]) => [x, y - 10, z]);
  put("dam.cut", "cut", "gat", [340, YA + 0.2, 80], `<path class="cutface" d="${poly(cutDam.map(([x, z]) => [x, YA, z]))}"/>${sideLifts(YA)}${Dt(grain, { size: 0.42, tone: "lo" })}<path class="bore" d="${poly(gal)}"/>${L(poly(galB.slice(0, 15), false), { tone: "lo", free: true })}${L(poly(gal), { tone: "mid" })}${Dt([at([296, YA - 8, 55])], { size: 0.9, tone: "hi" })}${L(poly(cutDam.map(([x, z]) => [x, YA, z])), { tone: "hi" })}`, [A.prism(YF, cutDam, YA - 0.1, YA + 0.1, { name: "dam.cut" })], { bias: 2 });
}
const S_EXIT = sOfX(383);
put("pipe.cut", "cut", "nyomocso", [420, YA + 1, 105], halfPipe(0, PIPE_L), [pipeTubeShape(6, PIPE_L - 2, "pipe.cut")], { bias: 4 });
const anchor = [[340, 60], [386, 60], [386, 128], [370, 142], [340, 142]];
wall("anchor.body", "body", "nyomocso", anchor, 158, YA, { tone: "mid" });
wall("anchor.shell", "shell", "nyomocso", anchor, YA, 210, { tone: "mid" });
{
  const route = G.cut(PIPE, S_EXIT, PIPE_L);
  const total = G.pathLength(route);
  const ribs = RIBS.map((s) => s - S_EXIT).filter((s) => s > 3);
  const radius = (t) => pipeR(S_EXIT + t * total) + 1.6;
  tubePieces(route, radius, P, { maxLength: 34, spacing: 3, gaps: ribs.map((s) => [s - 1, s + 1]) }).forEach((piece, i) => {
    if (piece.mid[0] > 512) return;
    put(`pipe.shell:${i}`, "shell", "nyomocso", piece.mid, tubeSvg(piece, { tone: "hi" }), [A.tube(piece.points, piece.radii, { name: "pipe.shell" })]);
  });
  ribs.forEach((s) => {
    const F = G.frameAlong(G.pointAlong(route, s), G.tangentAlong(route, s));
    turned("pipe.rib", "shell", "nyomocso", F, [[-1, pipeR(S_EXIT + s) + 4.4], [1, pipeR(S_EXIT + s) + 4.4]], { tone: "hi" });
  });
  const wire = tubePieces(PIPE, (t) => pipeR(t * PIPE_L) + 1.6, P, { maxLength: 60, spacing: 4, rings: { pitch: 17, fade: [-1, -0.9], tone: "mid" } });
  put("pipe.wire", "xray", "nyomocso", [420, YA, 105], wire.map((p) => tubeSvg(p, { tone: "hi" })).join(""), [pipeTubeShape(6, PIPE_L - 2, "pipe.wire")], { bias: 3 });
}
for (const x of [424, 470]) {
  const { c, r } = pipeAt(sOfX(x));
  const z = c[2] - r - 3;
  for (const [ya, yb, kind] of [[166, YA, "body"], [YA, 202, "shell"]]) wall(`saddle.${kind}`, kind, "nyomocso", [[x - 8, 28], [x + 8, 28], [x + 5, z], [x - 5, z]], ya, yb, { tone: "mid" });
}

const OGEE = (() => {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 0.5;
    pts.push([274 - 12 * Math.cos(a), 160 + 18 * Math.sin(a)]);
  }
  for (let i = 1; i <= 7; i++) {
    const x = 274 + i * 7;
    pts.push([x, 178 - 0.0128 * (x - 274) ** 1.85]);
  }
  const [xs, zs] = pts[pts.length - 1];
  const target = [432, 34];
  for (let i = 1; i <= 6; i++) pts.push([xs + ((target[0] - xs) * i) / 6, zs + ((target[1] - zs) * i) / 6]);
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    pts.push([432 + 24 * t, 34 - 11 * t + 7 * t * t]);
  }
  return pts;
})();
const zO = (x) => floorAt(OGEE, x);
const SP0 = Y0;
const SP1 = 112;
wall("spill.ogee", "body", "arapaszto", [[262, 0], [456, 0], ...[...OGEE].reverse()], SP0 + 8, SP1 - 8, { tone: "hi" }, {
  smooth: true,
  inner: L([300, 325, 350, 375, 400, 425].map((x) => seg([x, SP0 + 8, zO(x)], [x, SP1 - 8, zO(x)])).join(""), { tone: "faint" }),
});
const PIERS = [[SP0, SP0 + 8], [61, 69], [SP1 - 8, SP1]];
PIERS.forEach(([ya, yb], i) => {
  const outer = i !== 1;
  const foot = outer ? [[262, 0], [456, 0]] : OGEE.filter(([x]) => x <= 344).concat([[344, zO(344)]]);
  const lip = outer ? [[456, 46], [432, 50], [344, zO(344) + 16]] : [[344, zO(344) + 2]];
  const pts = [...foot, ...lip, [312, 196], [296, CREST], [262, CREST]];
  const ring = outer ? pts : [...foot, [312, 196], [296, CREST], [262, CREST]];
  wall(`spill.pier.${i}`, "body", "arapaszto", ring, ya, yb, { tone: "mid" });
});
box("spill.bridge", "body", "arapaszto", [259, SP0, CREST], [293, SP1, CREST + 2.4], { tone: "mid" }, { r: 0, extra: L(seg([267, SP0, CREST + 2.4], [267, SP1, CREST + 2.4]) + seg([285, SP0, CREST + 2.4], [285, SP1, CREST + 2.4]), { tone: "faint" }) });
for (const x of [260.4, 291.6]) {
  const posts = [];
  for (let y = SP0 + 3; y < SP1; y += 9.1) posts.push(seg([x, y, CREST + 2.4], [x, y, CREST + 9]));
  put("spill.rail", "body", "arapaszto", [x, 60, CREST + 6], L(posts.join("") + seg([x, SP0, CREST + 9], [x, SP1, CREST + 9]) + seg([x, SP0, CREST + 5.8], [x, SP1, CREST + 5.8]), { tone: "mid", free: true }), [A.box([x - 0.3, SP0, CREST + 2.4], [x + 0.3, SP1, CREST + 9], { name: "spill.rail" })]);
}
const BAYS = [[SP0 + 8, 61], [69, SP1 - 8]];
BAYS.forEach(([ya, yb], i) => {
  const arc = [];
  for (let j = 0; j <= 8; j++) {
    const a = Math.PI - 0.12 - (0.62 * j) / 8 + 0.31;
    arc.push([308 + 34 * Math.cos(a), 184 + 34 * Math.sin(a)]);
  }
  const plate = [...arc, ...[...arc].reverse().map(([x, z]) => [x + 2.4, z])];
  const ribs = L([2, 4, 6].map((j) => seg([arc[j][0] + 2.4, ya, arc[j][1]], [arc[j][0] + 2.4, yb, arc[j][1]])).join("") + [0.33, 0.66].map((t) => poly(arc.map(([x, z]) => [x + 2.4, ya + (yb - ya) * t, z]), false)).join(""), { tone: "lo" });
  const arms = L([ya + 5, yb - 5].map((y) => seg([arc[2][0] + 2.4, y, arc[2][1]], [306, y, 192]) + seg([arc[6][0] + 2.4, y, arc[6][1]], [306, y, 192])).join(""), { tone: "hi" }) + Dt([at([306, ya + 5, 192]), at([306, yb - 5, 192])], { size: 1.1, tone: "hi" });
  put(`spill.gate.${i}`, "body", "arapaszto", [282, (ya + yb) / 2, 190], `<g data-spillgate>${S(prismPaths(YF, plate, ya + 0.6, yb - 0.6, P, { smooth: true }), { tone: "hi", inner: ribs })}${arms}</g>`, [A.prism(YF, [[273, 180], [306, 180], [306, 212], [273, 212]], ya + 0.6, yb - 0.6, { name: "spill.gate" })], { bias: 0.4 });
  const surf = OGEE.filter(([x]) => x >= 274);
  const inset = 1.4;
  put(`spill.sheet.${i}`, "body", "arapaszto", [360, (ya + yb) / 2, 110], `<g class="sheet" data-sheet><path class="sheet-a" d="${poly([...surf.map(([x, z]) => [x, ya + inset, z + 2]), ...[...surf].reverse().map(([x, z]) => [x, yb - inset, z + 2])])}"/><path class="sheet-b" d="${poly([...surf.map(([x, z]) => [x, yb - inset, z + 2]), ...[...surf].reverse().map(([x, z]) => [x, yb - inset, z])])}"/></g>`, [A.prism(YF, [...surf.map(([x, z]) => [x, z + 2]), ...[...surf].reverse()], ya + inset, yb - inset, { name: "spill.sheet" })], { bias: 0.8 });
});

const bedLow = { tone: "lo" };
for (const [ya, yb, kind] of [[Y0, YA, "body"], [YA, 260, "shell"]]) {
  box(`basin.bed.${kind}`, kind, "alviz", [452, ya, 0], [505, yb, 28], bedLow, { r: 0 });
}
for (const y of [30, 48, 66, 84]) box("basin.block", "body", "arapaszto", [478, y, 28], [486, y + 9, 42], { tone: "mid" });
const basinFloor = [[505, 28], [452, 28], [damX(28), 28]];
const basinTop = (ya, yb) => poly([[damX(TW), ya, TW], [505, ya, TW], [505, yb, TW], [damX(TW), yb, TW]]);
const basinPoly = [[damX(TW), TW], [505, TW], [505, 28], [damX(28), 28]];
put("basin.water.back", "body", "alviz", [470, 100, 55], `<path class="w-top" d="${basinTop(SP1, YA)}"/><path class="w-top" d="${poly([[414, SP0, TW], [505, SP0, TW], [505, SP1, TW], [414, SP1, TW]])}"/>`, [A.prism(YF, basinPoly, Y0, YA, { name: "basin.water" })], { bias: 1.4 });
put("basin.water.cut", "cut", "alviz", [470, YA, 50], waterFace(YA, damX(TW), 505, TW, basinFloor, { lines: 4 }), [A.prism(YF, basinPoly, YA - 0.2, YA, { name: "basin.cut" })], { bias: 1.6 });
put("basin.water.front", "shell", "alviz", [470, 220, 55], `<path class="w-top" d="${basinTop(YA, 260)}"/>`, [A.prism(YF, basinPoly, YA, 260, { name: "basin.water" })], { bias: 1.4 });

const LAD = { y0: 260, y1: Y1, x0: 330, x1: 505, n: 12 };
{
  const dx = (LAD.x1 - LAD.x0) / LAD.n;
  for (let i = 0; i < LAD.n; i++) {
    const x0 = LAD.x0 + i * dx;
    const z = 190 - i * 10.6;
    const plan = { x: x0, y: LAD.y0, w: dx, d: LAD.y1 - LAD.y0, r: 0 };
    const pool = { x: x0 + 2, y: LAD.y0 + 3, w: dx - 4, d: LAD.y1 - LAD.y0 - 6, r: 0.6 };
    const low = Math.max(0, i < 8 ? 0 : 0);
    const notch = i % 2 ? pool.y + 1 : pool.y + pool.d - 6;
    put(`ladder.${i}`, "shell", "hallepcso", [x0 + dx / 2, 271, z / 2], S(k.slabOf(plan, low, z - low, P, 2), { tone: "mid" }) + `<path class="bore" d="${k.planOutline(pool, z, P, 2)}"/><path class="w-pool" d="${k.planOutline(pool, z, P, 2)}"/>` + L(k.planOutline(pool, z, P, 2), { tone: "mid" }) + `<path class="w-spout" d="${poly([[x0 + dx - 2, notch, z], [x0 + dx, notch, z], [x0 + dx, notch, z - 10.6], [x0 + dx, notch + 5, z - 10.6], [x0 + dx, notch + 5, z], [x0 + dx - 2, notch + 5, z]])}"/>`, [A.slab(plan, low, z - low, { name: "ladder" }, 2)], { bias: 0.5 });
  }
}

const C = [588, 142];
const PH = { x0: 505, x1: 672, y0: 84, y1: 232, top: 200, floor: 128 };
wall("sub.back", "body", "gephaz", [[PH.x0, 0], [PH.x1, 0], [PH.x1, BANK], [PH.x0, BANK]], PH.y0, C[1], { tone: "mid" });
box("sub.front", "shell", "gephaz", [PH.x0, C[1], 0], [PH.x1, PH.y1, BANK], { tone: "mid" }, { r: 0, inner: L([26, 52].map((z) => k.sideSeam({ x: PH.x0, y: C[1], w: PH.x1 - PH.x0, d: PH.y1 - C[1], r: 0 }, z, P, 2)).join(""), { tone: "faint" }) });

const curve = (p0, p1, p2, p3, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  const a = (1 - t) ** 3;
  const b = 3 * t * (1 - t) ** 2;
  const c = 3 * t * t * (1 - t);
  const d = t ** 3;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
});
const DT_OUT = [[C[0] - 18.5, 72], ...curve([C[0] - 21.5, 48], [C[0] - 24, 22], [C[0] - 10, 8], [C[0] + 16, 7]), [PH.x1, 9]];
const DT_IN = [[C[0] + 18.5, 72], ...curve([C[0] + 21.5, 52], [C[0] + 22, 42], [C[0] + 28, 38], [C[0] + 40, 38]), [PH.x1, 46]];
{
  const y = C[1];
  const outer = DT_OUT.map(([x, z]) => [x, y, z]);
  const inner = DT_IN.map(([x, z]) => [x, y, z]);
  const hole = [...outer, ...[...inner].reverse()];
  const frame = [[PH.x0, y, 0], [PH.x1, y, 0], [PH.x1, y, BANK], [PH.x0, y, BANK]];
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const inside = (x, z) => {
    let c = false;
    for (let i = 0, j = hole.length - 1; i < hole.length; j = i++) {
      const [xi, , zi] = hole[i];
      const [xj, , zj] = hole[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const grain = [];
  while (grain.length < 110) {
    const x = PH.x0 + 4 + rnd() * (PH.x1 - PH.x0 - 8);
    const z = 4 + rnd() * 70;
    if (![[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, b]) => inside(x + a, z + b))) grain.push(at([x, y, z]));
  }
  put("sub.cut", "cut", "gephaz", [588, y + 0.1, 40], `<path class="cutface" d="${poly(frame)}"/>${Dt(grain, { size: 0.42, tone: "lo" })}${L(poly(frame), { tone: "hi" })}`, [A.box([PH.x0, y - 0.1, 0], [PH.x1, y + 0.1, BANK], { name: "sub.cut" })], { bias: 1 });
  const steel = (list, off) => list.map(([x, z], i) => {
    const a = list[Math.max(0, i - 1)];
    const b = list[Math.min(list.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / len) * off, y, z + ((b[0] - a[0]) / len) * off];
  });
  const linerOut = poly([...outer, ...steel(DT_OUT, -2.4).reverse()]);
  const linerIn = poly([...inner, ...steel(DT_IN, 2.4).reverse()]);
  const ribs = [];
  const n = 9;
  const pick = (list, t) => {
    const pts = list.map(([x, z]) => [x, y, z]);
    return G.pointAlong(pts, G.pathLength(pts) * t);
  };
  for (let i = 0; i <= n; i++) {
    const a = pick(DT_OUT, i / n);
    const b = pick(DT_IN, i / n);
    const m = mid3(a, b);
    const h = G.mul3(G.sub3(a, b), 0.5);
    const w = 20 + 9 * (i / n);
    const arc = [];
    for (let j = 0; j <= 18; j++) {
      const t = (j / 18) * Math.PI;
      arc.push([m[0] + h[0] * Math.cos(t), y - w * Math.sin(t) * 0.55, m[2] + h[2] * Math.cos(t)]);
    }
    ribs.push(poly(arc, false));
  }
  const clip = `<clipPath id="dtclip"><path d="${poly(hole)}"/></clipPath>`;
  put("draft", "inner", "szivocso", [600, y + 0.3, 40], `${clip}<path class="bore" d="${poly(hole)}"/><g clip-path="url(#dtclip)">${L(ribs.join(""), { tone: "lo", free: true })}</g><path class="w-fill" d="${poly(hole)}"/><path class="cutface" d="${linerOut}${linerIn}"/>${L(poly(outer, false) + poly(inner, false), { tone: "hi" })}`, [A.box([565, y - 0.1, 6], [PH.x1, y + 0.4, 73], { name: "draft" })], { bias: 1.4 });
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const a = pick(DT_OUT, i / n);
    const b = pick(DT_IN, i / n);
    const m = mid3(a, b);
    const h = G.mul3(G.sub3(a, b), 0.5);
    const w = 20 + 9 * (i / n);
    rings.push(poly(Array.from({ length: 30 }, (_, j) => [m[0] + h[0] * Math.cos((j / 30) * Math.PI * 2), y + w * Math.sin((j / 30) * Math.PI * 2), m[2] + h[2] * Math.cos((j / 30) * Math.PI * 2)])));
  }
  put("draft.wire", "xray", "szivocso", [600, y + 1, 40], L(rings.join(""), { tone: "mid" }), [A.box([565, y - 20, 6], [PH.x1, y + 20, 73], { name: "draft.wire" })], { bias: 1.5 });
}

const scrollA = (t) => 2.4 + 10.6 * (1 - t) ** 0.85;
const R_IN = 29;
const TH = (t) => Math.PI / 2 - t * Math.PI * 1.94;
const scrollC = (t) => {
  const a = scrollA(t);
  const th = TH(t);
  return [C[0] + (R_IN + a) * Math.cos(th), C[1] + (R_IN + a) * Math.sin(th), BANK];
};
const RUN = { hub: 6.4, rim: 17.4, top: 87, bottom: 73, count: 13, sweep: -0.95 };
const VANE = { r: 23.4, length: 8.4, z0: 77, z1: 86, count: 20 };
const ROT = { r: 20, z0: 132, z1: 160, count: 12, top: [8.5, 18.6] };
const KEYS = [{ r: 4.6, z0: 92, z1: 103.4, count: 3 }, { r: 8, z0: 167, z1: 175, count: 8 }];
const PARTS_DATA = { centre: C, view: (62 * Math.PI) / 180, runner: RUN, vanes: VANE, rotor: ROT, keys: KEYS };
const PARTS = makeParts(k.iso, P, PARTS_DATA);
const { polar, path3 } = PARTS;
const pv = PARTS_DATA.view;
{
  const N = 72;
  const V2 = V;
  const buckets = [[], [], [], [], []];
  const quads = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < 8; j++) {
      const pt = (ii, jj) => {
        const t = ii / N;
        const a = scrollA(t) + 1.4;
        const c = scrollC(t);
        const th = TH(t);
        const phi = (jj / 8) * Math.PI;
        return [c[0] + a * Math.cos(phi) * Math.cos(th), c[1] + a * Math.cos(phi) * Math.sin(th), c[2] - a * Math.sin(phi)];
      };
      const th = TH((i + 0.5) / N);
      const phi = ((j + 0.5) / 8) * Math.PI;
      const nn = [Math.cos(phi) * Math.cos(th), Math.cos(phi) * Math.sin(th), -Math.sin(phi)];
      if (G.dot3(nn, V2) > 0 && Math.sin(th) > -0.25) {
        const d = poly([pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)]);
        buckets[G.toneOf(nn, P)].push(d);
        quads.push([pt(i, j), pt(i + 1, j)]);
      }
    }
  }
  const outerRim = [];
  const innerRim = [];
  const wallO = [];
  const wallI = [];
  const waterO = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = scrollA(t);
    const th = TH(t);
    outerRim.push(polar(R_IN + 2 * a + 1.8, th, BANK));
    waterO.push(polar(R_IN + 2 * a, th, BANK));
    innerRim.push(polar(R_IN - 0.6, th, BANK));
    wallO.push(polar(R_IN + 2 * a, th, BANK));
    wallI.push(polar(R_IN + 1, th, BANK));
  }
  const lowEdge = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const th = TH(t);
    if (Math.sin(th) < -0.35 && Math.cos(th) < 0.7) continue;
    let best = null;
    for (let j = 0; j <= 20; j++) {
      const a = scrollA(t) + 1.4;
      const phi = (j / 20) * Math.PI;
      const c = scrollC(t);
      const q = at([c[0] + a * Math.cos(phi) * Math.cos(th), c[1] + a * Math.cos(phi) * Math.sin(th), c[2] - a * Math.sin(phi)]);
      const score = q[1] + (Math.cos(th) > 0.3 ? q[0] * Math.max(0, Math.cos(th)) : 0) - (Math.cos(th) < -0.3 ? q[0] * Math.max(0, -Math.cos(th)) : 0);
      if (!best || score > best.score) best = { score, q };
    }
    lowEdge.push(best.q);
  }
  const lower = `<g class="iso-solid">${buckets.map((b, i) => (b.length ? `<path class="${i === 4 ? "iso-top" : "iso-shade"} seamless"${i < 4 ? ` data-shade="${i}"` : ""} d="${b.join("")}"/>` : "")).join("")}</g>${L(k.pathOf(lowEdge.filter((q) => q[1] > at([C[0], C[1], BANK])[1] - 6)), { tone: "hi", free: true })}`;
  const seams = [];
  for (let i = 3; i < 15; i++) {
    const t = i / 16;
    const th = TH(t);
    const a = scrollA(t);
    const c = scrollC(t);
    seams.push(poly(Array.from({ length: 9 }, (_, j) => {
      const phi = Math.PI * (j / 8);
      return [c[0] + a * Math.cos(phi) * Math.cos(th), c[1] + a * Math.cos(phi) * Math.sin(th), c[2] - a * Math.sin(phi)];
    }), false));
  }
  const face = `<path class="bore" d="${poly([...waterO, ...[...wallI].reverse()])}"/>${L(seams.join(""), { tone: "faint", free: true })}<path class="w-fill strong" d="${poly([...waterO, ...[...wallI].reverse()])}"/><path class="cutface" d="${poly([...outerRim, ...[...waterO].reverse()])}"/>${L(poly(outerRim, false) + poly(waterO, false), { tone: "hi", free: true })}`;
  const stay = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    stay.push(poly([polar(28.4, a, BANK + 0.4), polar(31.4, a + 0.12, BANK + 0.4), polar(31.2, a + 0.19, BANK + 0.4), polar(28.2, a + 0.08, BANK + 0.4)]));
  }
  const pit = `<path class="bore" d="${k.ring(C[0], C[1], R_IN, BANK - 2, P, 72)}"/>${L(k.ring(C[0], C[1], R_IN, BANK - 2, P, 72) + k.ring(C[0], C[1], 20, BANK - 5, P, 60), { tone: "mid" })}`;
  const upper = [];
  for (let i = 1; i < 22; i++) {
    const t = i / 22;
    const th = TH(t);
    const a = scrollA(t);
    const c = scrollC(t);
    upper.push(poly(Array.from({ length: 13 }, (_, j) => {
      const phi = Math.PI * (j / 12);
      return [c[0] + a * Math.cos(phi) * Math.cos(th), c[1] + a * Math.cos(phi) * Math.sin(th), c[2] + a * Math.sin(phi)];
    }), false));
  }
  const crown = [];
  for (let i = 0; i <= 60; i++) {
    const c = scrollC(i / 60);
    crown.push([c[0], c[1], c[2] + scrollA(i / 60)]);
  }
  const vanes = PARTS.vanes(30);
  const blades = PARTS.blades(0);
  const slot = (side, list) => `<g data-blades="${side}">${Array.from({ length: RUN.count }, (_, i) => `<path class="blade" d="${list[i]?.d ?? ""}"/><path class="blade-edge" d="${list[i]?.edge ?? ""}"/>`).join("")}</g>`;
  const vane = (side) => `<path class="vane-side" data-vane="${side}Side" d="${vanes[`${side}Side`]}"/><path class="vane-top" data-vane="${side}Top" d="${vanes[`${side}Top`]}"/>`;
  const HUBF = up(C[0], C[1], 0);
  const band = (from, to) => {
    const a = [];
    const b = [];
    for (let i = 0; i <= 24; i++) {
      const th = from + ((to - from) * i) / 24;
      a.push(polar(18.2, th, 76));
      b.push(polar(17.6, th, 70));
    }
    return `<path class="blade-band" d="${poly([...a, ...b.reverse()])}"/>`;
  };
  const hub = S(G.solidOf([[71, 2.6], [73, 5, 1], [80, 6.6, 1], [87, 6.8, 1], [90, 6.2, 1], [91, 4.8]], HUBF, P, { steps: 40 }), { tone: "hi" });
  const IN = G.frameOf([582, YA, BANK], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  const ringAt = (s0, r) => G.circleOf(IN, s0, r, P, 64);
  const bandHull = k.pathOf(G.hullOf([0, 4].flatMap((s0) => Array.from({ length: 64 }, (_, i) => at(G.pointOf(IN, s0, 18.5, (i / 64) * Math.PI * 2))))), true);
  const inlet = `<path class="flange" fill-rule="evenodd" d="${bandHull}${ringAt(4, 13.4)}"/><path class="flange-face" fill-rule="evenodd" d="${ringAt(4, 18.5)}${ringAt(4, 13.4)}"/>${Dt(G.dotsOf(IN, 4, 16, 14, P, { all: true }), { size: 0.6, tone: "hi" })}`;
  const turbine = `${wrap("inner", "csigahaz", lower + pit)}${wrap("inner", "csigahaz", face + inlet)}${wrap("inner", "csigahaz", `<path class="stay" d="${stay.join("")}"/>`)}${wrap("inner", "turbina", `${vane("back")}${band(pv + Math.PI / 2, pv + Math.PI * 1.5)}${slot("back", blades.back)}${hub}${slot("front", blades.front)}${band(pv - Math.PI / 2, pv + Math.PI / 2)}${vane("front")}`)}${wrap("xray", "csigahaz", L(upper.join("") + poly(crown, false), { tone: "lo", free: true }))}`;
  const ringO = outerRim.map(([x, y]) => [x, y]);
  put("turbine", "raw", null, [C[0], C[1], 80], turbine, [A.extruded(ringO, 68, 22, { name: "turbine" })], { bias: 3, raw: true });
}

const F0 = up(C[0], C[1], 0);
{
  const sector = (r0, r1, z0, z1, from, to, tone = "hi") => {
    const N = 40;
    const as = Array.from({ length: N + 1 }, (_, i) => pv + from + ((to - from) * i) / N);
    const f = (a) => Math.cos(a - pv);
    const quad = (r, a0, a1) => poly([polar(r, a0, z0), polar(r, a1, z0), polar(r, a1, z1), polar(r, a0, z1)]);
    const strip = (r, test, flip) => {
      const b = [[], [], [], [], []];
      const all = [];
      for (let i = 0; i < N; i++) {
        const m = (as[i] + as[i + 1]) / 2;
        if (!test(f(m))) continue;
        const nn = [Math.cos(m) * flip, Math.sin(m) * flip, 0];
        b[G.toneOf(nn, P)].push(quad(r, as[i], as[i + 1]));
        all.push(quad(r, as[i], as[i + 1]));
      }
      return `<path class="iso-fill" d="${all.join("")}"/>${b.map((d, i) => (d.length ? `<path class="iso-shade seamless" data-shade="${Math.min(3, i)}" d="${d.join("")}"/>` : "")).join("")}`;
    };
    const topFace = poly([...as.map((a) => polar(r1, a, z1)), ...[...as].reverse().map((a) => polar(r0, a, z1))]);
    const ends = [as[0], as[N]].map((a) => poly([polar(r0, a, z0), polar(r1, a, z0), polar(r1, a, z1), polar(r0, a, z1)]));
    const visOut = as.filter((a) => f(a) >= 0);
    const visIn = as.filter((a) => f(a) <= 0.0);
    const lo = L(poly(visIn.map((a) => polar(r0, a, z0)), false), { tone: "lo", free: true });
    void visOut;
    return { inner: strip(r0, (c) => c < 0, -1), outer: strip(r1, (c) => c > 0, 1), top: `<path class="iso-top" d="${topFace}"/>${L(topFace, { tone })}`, ends: `<path class="cutface" d="${ends.join("")}"/>${L(ends.join(""), { tone })}`, lo };
  };
  const from = (74 * Math.PI) / 180;
  const to = (286 * Math.PI) / 180;
  const core = sector(22, 33, 131, 161, from, to);
  const frame = sector(33, 37.5, 128, 163, from, to, "hi");
  const slots = [[], [], []];
  const loops = [[], [], []];
  const M = 42;
  for (let i = 0; i < M; i++) {
    const a = pv + from + ((to - from) * (i + 0.5)) / M;
    if (Math.cos(a - pv) < -0.05) slots[i % 3].push(poly([polar(22, a, 132), polar(22, a, 161)], false));
    loops[i % 3].push(poly([polar(22, a, 161), polar(23, a, 164.5), polar(26.5, a + 0.09, 165), polar(28.5, a + 0.1, 161)], false));
  }
  const ducts = L([138, 146, 154].map((z) => poly(Array.from({ length: 31 }, (_, i) => polar(22, pv + Math.PI / 2 + (Math.PI * i) / 30, z)), false)).join(""), { tone: "faint", free: true });
  const coil = (w) => `<path class="coil" data-w="${w}" d="${slots[w].join("")}${loops[w].join("")}"/>`;
  const pole = PARTS.poles(0);
  const rotor = `${S(G.solidOf([[132, 19], [160, 19]], F0, P, { steps: 64 }), { tone: "hi" })}<path class="pole" data-rotor="faces" d="${pole.faces}"/><path class="pole-coil" data-rotor="coils" d="${pole.coils}"/><path class="pole-spoke" data-rotor="spokes" d="${pole.spokes}"/>${L(k.ring(C[0], C[1], 18.6, 160, P, 60) + k.ring(C[0], C[1], 8.5, 160, P, 40), { tone: "mid" })}`;
  const feet = [];
  for (const a of [pv + 2.0, pv - 2.0, pv + 3.14]) feet.push(S(k.cylinder(...polar(35, a, 0).slice(0, 2), 2.4, 124, 5, P, 18), { tone: "mid" }));
  const lowBracket = `${S(k.cylinder(C[0], C[1], 11, 119, 8, P, 40), { tone: "mid" })}${L(k.ring(C[0], C[1], 8, 127, P, 32), { tone: "lo" })}`;
  const arms = [];
  for (let i = 0; i < 6; i++) {
    const a = pv + Math.PI / 6 + (i * Math.PI) / 3;
    if (Math.abs(((a - pv + Math.PI) % (2 * Math.PI)) - Math.PI) < 1.2) continue;
    arms.push([Math.cos(a - pv), S(prismPaths(G.frameOf([C[0], C[1], 0], [-Math.sin(a), Math.cos(a), 0], [Math.cos(a), Math.sin(a), 0], [0, 0, 1]), [[7, 164], [35, 164], [35, 166.5], [7, 168.5]], -1.4, 1.4, P), { tone: "mid" })]);
  }
  arms.sort((p, q) => p[0] - q[0]);
  const shaft = S(G.solidOf([[90, 4.6], [128, 4.6]], F0, P, { steps: 32 }), { tone: "hi" }) + S(G.solidOf([[104, 7], [108, 7]], F0, P, { steps: 36 }), { tone: "hi", inner: "" }) + Dt(G.dotsOf(F0, 108, 5.8, 10, P, { all: true }), { size: 0.5 });
  const top = S(G.solidOf([[161, 9.5], [166, 9.5]], F0, P, { steps: 40 }), { tone: "mid" }) + S(G.solidOf([[166, 8], [176, 8]], F0, P, { steps: 40 }), { tone: "hi" }) + `<path class="iso-line" data-tone="mid" data-keys d="${PARTS.keys(0)}"/>` + S(G.solidOf([[176, 9], [178, 9], [181, 6.6, 1], [182.6, 3, 1], [183, 0]], F0, P, { steps: 40 }), { tone: "hi" }) + L(G.arcOf(F0, 171, 8, P), { tone: "lo" });
  const gen = `${wrap("inner", "turbina", shaft)}${wrap("inner", "generator", lowBracket + feet.join("") + frame.inner + core.inner + ducts + coil(0) + coil(1) + coil(2) + core.lo + rotor + core.outer + frame.outer + core.ends + frame.ends + core.top + frame.top + `<g class="coils-top">${loops.map((d, w) => `<path class="coil" data-w="${w}" d="${d.join("")}"/>`).join("")}</g>` + arms.map((a) => a[1]).join(""))}${wrap("inner", "generator", top)}`;
  put("generator", "raw", null, [C[0], C[1], 145], gen, [A.solid(F0, [[90, 5], [118, 5], [119, 37.5], [166, 37.5], [167, 9], [183, 9]], { name: "generator" })], { bias: 4, raw: true });
}
wall("hall.back", "body", "gephaz", [[PH.x0, BANK], [PH.x1, BANK], [PH.x1, PH.top - 8], [PH.x0, PH.top - 8]], PH.y0, PH.y0 + 6, { tone: "mid" }, {
  extra: L([535, 565, 595, 625].map((x) => seg([x, PH.y0 + 6, PH.floor], [x, PH.y0 + 6, PH.top - 8])).join("") + seg([PH.x0, PH.y0 + 6, 184], [PH.x1, PH.y0 + 6, 184]), { tone: "faint" }),
});
wall("hall.left", "body", "gephaz", [[PH.x0, BANK], [PH.x0 + 6, BANK], [PH.x0 + 6, PH.top - 8], [PH.x0, PH.top - 8]], PH.y0 + 6, C[1], { tone: "mid" });
wall("hall.floor", "body", "gephaz", [[PH.x0 + 6, PH.floor - 6], [PH.x1, PH.floor - 6], [PH.x1, PH.floor], [PH.x0 + 6, PH.floor]], PH.y0 + 6, 118, { tone: "hi" }, { extra: L(seg([PH.x0 + 6, 108, PH.floor], [PH.x1, 108, PH.floor]), { tone: "faint" }) });
for (const [i, x] of [516, 527, 538].entries()) {
  box("hall.cabinet", "inner", "vezerlo", [x, 91, PH.floor], [x + 10, 99, PH.floor + 24], { tone: "mid" }, {
    extra: Dt([0, 1, 2].map((j) => at([x + 3 + j * 2, 99, PH.floor + 20])), { size: 0.6, tone: "hi" }) + L(k.pathOf([at([x + 2, 99, PH.floor + 14]), at([x + 8, 99, PH.floor + 14]), at([x + 8, 99, PH.floor + 4]), at([x + 2, 99, PH.floor + 4])], true), { tone: "lo" }) + (i === 1 ? "" : ""),
  });
}
{
  const c = { x0: 628, x1: 670, y0: 90, y1: 124, z0: 152, z1: 190 };
  box("scada.floor", "inner", "vezerlo", [c.x0, c.y0, c.z0 - 3], [c.x1, c.y1, c.z0], { tone: "hi" });
  for (const x of [c.x0 + 3, c.x1 - 3]) box("scada.post", "inner", "vezerlo", [x - 1.2, c.y1 - 4, PH.floor - 6], [x + 1.2, c.y1 - 1.6, c.z0 - 3], { tone: "mid" });
  const y = c.y0 + 0.4;
  const pan = (x0, z0, x1, z1) => poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]);
  const mimic = L(poly([[634, y, 180], [642, y, 180], [642, y, 174], [650, y, 174]], false) + poly([[654, y, 172], [657, y, 177], [660, y, 173], [664, y, 179]], false), { tone: "hi", free: true });
  const lamps = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) lamps.push([...at([633 + i * 4, y, 166.5 - j * 3]), i * 7 + j * 3]);
  put("scada.wall", "inner", "vezerlo", [649, y, 172], `<path class="screen" d="${pan(632, 170, 651, 184)}${pan(653, 170, 666, 184)}"/>${mimic}${L(pan(632, 170, 651, 184) + pan(653, 170, 666, 184), { tone: "mid" })}<g class="lamps">${lamps.map(([x, yy, d]) => `<circle cx="${r1(x)}" cy="${r1(yy)}" r=".85" style="animation-delay:${-d * 137}ms"/>`).join("")}</g>`, [A.box([630, y - 0.2, 160], [668, y + 0.2, 186], { name: "scada.wall" })], { bias: 0.4 });
  rail("scada.desk", "inner", "vezerlo", [[104, c.z0], [111, c.z0], [111, c.z0 + 6], [104, c.z0 + 9]], 636, 662, { tone: "hi" }, { extra: Dt([640, 645, 650, 655, 659].map((x) => at([x, 109, c.z0 + 6.9])), { size: 0.6, tone: "hi" }) });
  put("scada.glass", "inner", "vezerlo", [649, c.y1, 172], `<path class="glass" d="${poly([[c.x0, c.y1, c.z0], [c.x1, c.y1, c.z0], [c.x1, c.y1, c.z1], [c.x0, c.y1, c.z1]])}"/>${L([c.x0, 642, 656, c.x1].map((x) => seg([x, c.y1, c.z0], [x, c.y1, c.z1])).join("") + poly([[c.x0, c.y0, c.z1], [c.x0, c.y1, c.z1], [c.x1, c.y1, c.z1], [c.x1, c.y0, c.z1]], false) + seg([c.x1, c.y0, c.z0], [c.x1, c.y0, c.z1]), { tone: "mid" })}`, [A.box([c.x0, c.y1 - 0.2, c.z0], [c.x1, c.y1, c.z1], { name: "scada.glass" })], { bias: 0.6 });
}
{
  const plan = { x: PH.x0, y: PH.y0, w: PH.x1 - PH.x0, d: PH.y1 - PH.y0, r: 0 };
  const y = PH.y1;
  const win = [];
  const bars = [];
  for (let i = 0; i < 6; i++) {
    const x = PH.x0 + 14 + i * 24;
    win.push(poly([[x, y, 130], [x + 16, y, 130], [x + 16, y, 184], [x, y, 184]]));
    for (const z of [143.5, 157, 170.5]) bars.push(seg([x, y, z], [x + 16, y, z]));
    bars.push(seg([x + 8, y, 130], [x + 8, y, 184]));
  }
  const xr = PH.x1;
  for (let i = 0; i < 5; i++) {
    const yy = PH.y0 + 14 + i * 26;
    win.push(poly([[xr, yy, 138], [xr, yy + 16, 138], [xr, yy + 16, 184], [xr, yy, 184]]));
    for (const z of [153, 168]) bars.push(seg([xr, yy, z], [xr, yy + 16, z]));
  }
  const door = poly([[528, y, 81], [552, y, 81], [552, y, 112], [528, y, 112]]);
  const slats = [87, 93, 99, 105].map((z) => seg([528, y, z], [552, y, z])).join("");
  put("hall.shell", "shell", "gephaz", [590, 160, 140], S(k.slabOf(plan, BANK, PH.top - 8 - BANK, P, 2), { tone: "hi", inner: L(k.sideSeam(plan, 122, P, 2) + k.sideSeam(plan, 188, P, 2), { tone: "lo" }) }) + `<path class="pane" d="${win.join("")}"/>` + L(win.join(""), { tone: "mid" }) + L(bars.join(""), { tone: "lo" }) + `<path class="bore" d="${door}"/>` + L(slats, { tone: "lo" }) + L(door, { tone: "mid" }) + k.faceTextSvg(k.sideMatrix([566, y], 98, P, "left"), "VÍZERŐMŰ · 1. GÉPEGYSÉG", { size: 6.6, tone: "hi" }), [A.slab(plan, BANK, PH.top - 8 - BANK, { name: "hall.shell" }, 2)], { bias: 1 });
  const roof = { x: PH.x0 - 4, y: PH.y0 - 4, w: plan.w + 8, d: plan.d + 8, r: 1 };
  put("hall.roof", "shell", "gephaz", [590, 160, 196], S(k.slabOf(roof, PH.top - 8, 8, P, 2, 0.8), { tone: "hi" }) + L(Array.from({ length: 12 }, (_, i) => k.lineOnTop([roof.x + 14 + i * 13.4, roof.y], [roof.x + 14 + i * 13.4, roof.y + roof.d], PH.top, P)).join(""), { tone: "faint" }), [A.slab(roof, PH.top - 8, 8, { name: "hall.roof" }, 2)], { bias: 1 });
  for (const [x, yy] of [[548, 130], [600, 130], [600, 190]]) turned("hall.vent", "shell", "gephaz", up(x, yy, PH.top), [[0, 6], [5, 6], [5, 7.6], [7, 7.6], [9, 4, 1], [10, 0]], { tone: "mid" });
  const e = (a, b) => seg(a, b);
  put("hall.wire", "xray", null, [590, 90, 140], L([e([PH.x0, PH.y0, BANK], [PH.x1, PH.y0, BANK]), e([PH.x0, PH.y0, BANK], [PH.x0, PH.y0, PH.top]), e([PH.x0, PH.y0, BANK], [PH.x0, PH.y1, BANK])].join(""), { tone: "faint", free: true }), [A.box([PH.x0, PH.y0, BANK], [PH.x1, PH.y0 + 0.2, PH.top], { name: "hall.wire" })], { bias: -5 });
}

const RACK = { x0: 238, x1: 252, y0: 160, y1: 208, z0: 100, z1: 160 };
{
  const back = L([seg([RACK.x1, RACK.y0, RACK.z0], [RACK.x1, RACK.y0, RACK.z1])].join(""), { tone: "lo" });
  void back;
  wall("intake.cheek.back", "inner", "gereb", [[RACK.x0 - 3, RACK.z0], [262, RACK.z0], [262, RACK.z1 + 6], [RACK.x1 - 3, RACK.z1 + 6]], RACK.y0 - 4, RACK.y0, { tone: "mid" });
  const bars = [];
  for (let y = RACK.y0 + 2; y <= RACK.y1 - 1; y += 3.2) bars.push(seg([RACK.x0, y, RACK.z0], [RACK.x1, y, RACK.z1]));
  const cross = [0.02, 0.25, 0.5, 0.75, 0.98].map((t) => seg([RACK.x0 + 14 * t, RACK.y0, RACK.z0 + 60 * t], [RACK.x0 + 14 * t, RACK.y1, RACK.z0 + 60 * t]));
  const frame = poly([[RACK.x0, RACK.y0, RACK.z0], [RACK.x0, RACK.y1, RACK.z0], [RACK.x1, RACK.y1, RACK.z1], [RACK.x1, RACK.y0, RACK.z1]]);
  put("intake.rack", "inner", "gereb", [245, 184, 130], `<path class="rackface" d="${frame}"/>${L(bars.join(""), { tone: "hi" })}${L(cross.join("") + frame, { tone: "hi" })}`, [A.prism(YF, [[RACK.x0, RACK.z0], [RACK.x0 + 2, RACK.z0], [RACK.x1 + 1, RACK.z1], [RACK.x1, RACK.z1]], RACK.y0, RACK.y1, { name: "intake.rack" })], { bias: 1 });
  box("intake.sill", "inner", "gereb", [232, RACK.y0 - 4, 96], [262, RACK.y1, 100], { tone: "mid" });
  box("intake.hood", "inner", "gereb", [246, RACK.y0 - 4, 162], [262, RACK.y1, 167], { tone: "mid" });
  const slot = poly([[266, YA + 0.4, 147], [274, YA + 0.4, 147], [274, YA + 0.4, CREST], [266, YA + 0.4, CREST]]);
  put("gate.slot", "cut", "gereb", [270, YA + 0.4, 160], `<path class="bore" d="${slot}"/>${L(seg([266, YA + 0.4, 147], [266, YA + 0.4, CREST]) + seg([274, YA + 0.4, 147], [274, YA + 0.4, CREST]), { tone: "mid" })}`, [A.box([266, YA + 0.3, 147], [274, YA + 0.4, CREST], { name: "gate.slot" })], { bias: 3 });
  const plan = { x: 267.4, y: YA + 0.6, w: 5.2, d: 5, r: 0.3 };
  const gate = S(k.slabOf(plan, 109, 42, P, 2), { tone: "hi", lit: true, inner: L([119, 130, 141].map((z) => k.sideSeam(plan, z, P, 2)).join(""), { tone: "mid" }) }) + L(seg([270, YA + 3, 151], [270, YA + 3, CREST + 14]), { tone: "hi", free: true });
  put("gate", "inner", "gereb", [270, YA + 4, 140], `<g data-gate>${gate}</g>`, [A.slab(plan, 109, 42 + 48, { name: "gate" }, 2)], { bias: 5 });
  box("hoist.base", "solid", "gereb", [262, YA - 14, CREST + 2.4], [280, YA + 14, CREST + 5], { tone: "hi" });
  for (const y of [YA - 12, YA + 8]) box("hoist.leg", "solid", "gereb", [268, y, CREST + 5], [272, y + 4, CREST + 24], { tone: "hi" });
  box("hoist.beam", "solid", "gereb", [265, YA - 14, CREST + 24], [275, YA + 14, CREST + 29], { tone: "hi" });
  turned("hoist.drum", "solid", "gereb", G.frameOf([270, YA - 8, CREST + 14], [0, 1, 0], [1, 0, 0], [0, 0, 1]), [[0, 4], [16, 4]], { tone: "hi" });
}

for (const [ya, yb, kind] of [[PH.y0, C[1], "body"], [C[1], 240, "shell"]]) {
  const bed = [[PH.x1, 0], [760, 0], [760, 34], [744, 32], [690, 8], [PH.x1, 8]];
  wall(`tail.bed.${kind}`, kind, "alviz", bed, ya, yb, { tone: "lo" });
}
const tailFloor = [[760, 34], [744, 32], [690, 8], [PH.x1, 8]];
const tailPoly = [[PH.x1, TW], [760, TW], ...tailFloor];
put("tail.water.back", "body", "alviz", [715, 110, 60], `<path class="w-top" d="${poly([[PH.x1, PH.y0, TW], [760, PH.y0, TW], [760, C[1], TW], [PH.x1, C[1], TW]])}"/>`, [A.prism(YF, tailPoly, PH.y0, C[1], { name: "tail.water" })], { bias: 1 });
put("tail.water.cut", "cut", "alviz", [715, C[1], 45], waterFace(C[1], PH.x1, 760, TW, tailFloor, { lines: 5 }), [A.prism(YF, tailPoly, C[1] - 0.2, C[1], { name: "tail.cut" })], { bias: 1.5 });
put("tail.water.front", "shell", "alviz", [715, 200, 60], `<path class="w-top" d="${poly([[PH.x1, C[1], TW], [760, C[1], TW], [760, 240, TW], [PH.x1, 240, TW]])}"/>`, [A.prism(YF, tailPoly, C[1], 240, { name: "tail.water" })], { bias: 1 });
{
  const slots = [];
  for (const y of [104, 126]) slots.push(poly([[PH.x1 + 0.4, y, 82], [PH.x1 + 0.4, y + 16, 82], [PH.x1 + 0.4, y + 16, 116], [PH.x1 + 0.4, y, 116]]));
  void slots;
}

box("bank.back", "body", null, [PH.x0, Y0, 0], [760, PH.y0, BANK], { tone: "mid" }, { r: 0, inner: L([22, 44, 62].map((z) => k.sideSeam({ x: PH.x0, y: Y0, w: 760 - PH.x0, d: PH.y0 - Y0, r: 0 }, z, P, 2)).join(""), { tone: "faint" }) });
const BX1 = 1262;
const stripBed = { x: PH.x0, y: 240, w: 760 - PH.x0, d: Y1 - 240, r: 0 };
put("strip.bed", "solid", "alviz", [630, 261, 17], S(k.slabOf(stripBed, 0, 32, P, 2), { tone: "mid", inner: L([11, 22].map((z) => poly(Array.from({ length: 30 }, (_, i) => [PH.x0 + (255 * i) / 29, Y1, z + wave(i * 14, z, 1.4)]), false)).join(""), { tone: "faint", free: true }) }), [A.slab(stripBed, 0, 32, { name: "strip.bed" }, 2)]);
box("strip.quay", "solid", "alviz", [PH.x0, 232, 0], [760, 240, 70], { tone: "mid" }, { r: 0 });
const riverBed = { x: 760, y: 196, w: BX1 - 760, d: Y1 - 196, r: 0 };
put("river.bed", "solid", "alviz", [1010, 240, 17], S(k.slabOf(riverBed, 0, 32, P, 2), { tone: "mid", inner: L([11, 22].map((z) => poly(Array.from({ length: 60 }, (_, i) => [760 + (502 * i) / 59, Y1, z + wave(i * 14 + 400, z, 1.4)]), false)).join(""), { tone: "faint", free: true }) }), [A.slab(riverBed, 0, 32, { name: "river.bed" }, 2)]);
const bankEdge = (x, b, p, a) => b + wave(x * 1.1, p, a);
const BANKS = [[0, 34, () => 202], [34, 16, (x) => bankEdge(x, 198, 1, 2.4)], [50, 14, (x) => bankEdge(x, 192, 2.2, 2.6)], [64, BANK - 64, (x) => bankEdge(x, 184, 3.6, 2.8)]];
BANKS.forEach(([z, h, f], i) => {
  const edge = Array.from({ length: 41 }, (_, j) => {
    const x = 760 + ((BX1 - 760) * j) / 40;
    return [x, f(x)];
  });
  const ring = [[760, Y0], [BX1, Y0], ...edge.reverse()];
  put(`bank.${i}`, "solid", null, [1010, 110, z + h / 2], S(k.extrude(ring, z, h, P, { convex: false }), { tone: i === 3 ? "hi" : "lo" }), [A.extruded(ring, z, h, { name: `bank.${i}` })], { bias: i * 0.1 });
});
const riverTopBack = Array.from({ length: 41 }, (_, j) => {
  const x = 760 + ((BX1 - 760) * j) / 40;
  return [x, BANKS[3][2](x), TW];
});
put("river.water", "solid", "alviz", [1000, 245, 60], `<path class="w-top" d="${poly([...riverTopBack, [BX1, Y1, TW], [760, Y1, TW]])}"/>${waterFace(Y1, PH.x0, BX1, TW, [[BX1, 32], [PH.x0, 32]], { lines: 4 })}<path class="w-face side" d="${poly([[BX1, Y1, TW], [BX1, 190, TW], [BX1, 202, 32], [BX1, Y1, 32]])}"/><path class="w-edge" d="${poly([[BX1, 190, TW], [BX1, Y1, TW], [BX1, Y1, 32], [BX1, 202, 32]], false)}"/>`, [A.box([760, 200, 32], [BX1, Y1, TW], { name: "river.water" }), A.box([PH.x0, 240, 32], [760, Y1, TW], { name: "strip.water" })], { bias: 2 });
put("strip.water", "solid", "alviz", [630, 261, 60], `<path class="w-top" d="${poly([[PH.x0, 240, TW], [760, 240, TW], [760, Y1, TW], [PH.x0, Y1, TW]])}"/>`, [A.box([PH.x0, 240, 32.2], [760, Y1, TW], { name: "strip.top" })], { bias: 1 });

const LVY = [130, 142, 154];
const BUSZ = 142;
for (const y of LVY) {
  tube("bus", "inner", "generator", [[624, y, BUSZ], [676, y, BUSZ]], 2.6, { tone: "hi", maxLength: 60 });
  tube("bus", "solid", "trafo", [[676, y, BUSZ], [788, y, BUSZ], [788, y, 128]], 2.6, { tone: "hi", bend: 7, maxLength: 60 });
}
box("bus.terminal", "inner", "generator", [618, 124, 134], [627, 160, 150], { tone: "hi" });
for (const [kind, x] of [["solid", 748 + 16]]) {
  for (const y of [124, 160]) box("bus.post", kind, "trafo", [x - 1.6, y - 1.6, BANK], [x + 1.6, y + 1.6, 137], { tone: "mid" });
  box("bus.beam", kind, "trafo", [x - 2, 121, 136.4], [x + 2, 163, 139.4], { tone: "mid" });
}
const bushing = (h, r, sheds) => {
  const out = [[0, r * 1.25], [2, r * 1.25], [2, r * 0.7]];
  const step = (h - 5) / sheds;
  for (let i = 0; i < sheds; i++) {
    const z = 2.6 + i * step;
    out.push([z, r * 0.62], [z + step * 0.35, r], [z + step * 0.6, r], [z + step * 0.72, r * 0.62]);
  }
  out.push([h - 2, r * 0.6], [h - 2, r * 0.8], [h, r * 0.8]);
  return out;
};
const TR = { x0: 780, x1: 836, y0: 122, y1: 162, z0: 86, z1: 118 };
box("tr.pad", "solid", "trafo", [770, 110, BANK], [848, 174, BANK + 3], { tone: "mid" }, { r: 2, steps: 3 });
for (const y of [128, 152]) box("tr.rail", "solid", "trafo", [774, y, BANK + 3], [844, y + 3, BANK + 6], { tone: "mid" });
{
  const tank = { x: TR.x0, y: TR.y0, w: TR.x1 - TR.x0, d: TR.y1 - TR.y0, r: 2 };
  put("tr.tank", "solid", "trafo", [808, 142, 102], S(k.slabOf(tank, TR.z0, TR.z1 - TR.z0, P, 4, 1), { tone: "hi", inner: L(k.sideSeam(tank, 113, P, 4) + k.sideSeam(tank, 90, P, 4), { tone: "lo" }) }) + Dt(k.corners(tank, 4).map(([x, y]) => at([x, y, TR.z1])), { size: 0.6 }), [A.slab(tank, TR.z0, TR.z1 - TR.z0, { name: "tr.tank" }, 4)]);
  for (let i = 0; i < 9; i++) box("tr.fin", "solid", "trafo", [TR.x0 + 5 + i * 5.4, TR.y1, 90], [TR.x0 + 7.4 + i * 5.4, TR.y1 + 7, 113], { tone: "hi" }, { r: 0.4 });
  for (let i = 0; i < 6; i++) box("tr.fin", "solid", "trafo", [TR.x1, TR.y0 + 4 + i * 5.6, 90], [TR.x1 + 6, TR.y0 + 6.4 + i * 5.6, 113], { tone: "hi" }, { r: 0.4 });
  for (const y of LVY) turned("tr.lv", "solid", "trafo", up(788, y, TR.z1), bushing(11, 2.6, 3), { tone: "hi" });
  for (const y of [126, 142, 158]) turned("tr.hv", "solid", "trafo", up(818, y, TR.z1), bushing(31, 3.5, 8), { tone: "hi" });
  const cons = G.frameOf([800, 126, 129], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
  for (const y of [128, 154]) box("tr.cons.leg", "solid", "trafo", [798.6, y, TR.z1], [801.4, y + 2, 125], { tone: "mid" });
  turned("tr.conservator", "solid", "trafo", cons, [[0, 5], [32, 5]], { tone: "hi" }, { inner: L([6, 26].map((s) => G.arcOf(cons, s, 5, P)).join(""), { tone: "lo" }), extra: L(G.circleOf(cons, 32, 3, P, 24), { tone: "lo" }) });
}
box("fire.wall", "solid", "trafo", [772, 104, BANK], [846, 108, 128], { tone: "mid" }, { r: 0, inner: L([96, 112].map((z) => k.sideSeam({ x: 772, y: 104, w: 74, d: 4, r: 0 }, z, P, 2)).join(""), { tone: "faint" }) });

const HVY = [126, 142, 158];
const BZ = 146;
for (const y of HVY) {
  tube("yard.bus", "solid", "kapcsolo", [[818, y, 149], [826, y, 151], [858, y, BZ]], 0.8, { tone: "hi", bend: 5 });
  for (const x of [866, 876]) {
    box("yard.foot", "solid", "kapcsolo", [x - 3, y - 3, BANK], [x + 3, y + 3, BANK + 3], { tone: "mid" });
    turned("yard.column", "solid", "kapcsolo", up(x, y, BANK + 3), [[0, 1.4], [26, 1.4]], { tone: "mid" });
    turned("yard.post", "solid", "kapcsolo", up(x, y, BANK + 29), bushing(32, 2.8, 7), { tone: "hi" });
  }
  turned("yard.breaker", "solid", "kapcsolo", G.frameOf([858, y, BZ], [1, 0, 0], [0, 1, 0], [0, 0, 1]), [[0, 1.6], [2, 2.6], [11, 2.6], [12, 1.6], [14, 1.6], [15, 2.6], [24, 2.6], [26, 1.6]], { tone: "hi" });
  tube("yard.bus2", "solid", "kapcsolo", [[884, y, BZ], [904, y, BZ]], 0.8, { tone: "hi" });
  box("yard.foot", "solid", "kapcsolo", [901, y - 3, BANK], [907, y + 3, BANK + 3], { tone: "mid" });
  turned("yard.column", "solid", "kapcsolo", up(904, y, BANK + 3), [[0, 1.4], [28, 1.4]], { tone: "mid" });
  turned("yard.post", "solid", "kapcsolo", up(904, y, BANK + 31), bushing(31, 2.6, 7), { tone: "hi" });
}
box("yard.slab", "solid", "kapcsolo", [854, 112, BANK - 0.2], [918, 172, BANK + 0.4], { tone: "lo" }, { r: 2 });

const TY = 122;
function lattice(ax, ay, bx, by, z0, z1, w0, w1, panels) {
  const near = [];
  const far = [];
  const pt = (sx, sy, t) => {
    const w = w0 + (w1 - w0) * t;
    return [ax + (bx - ax) * t + sx * w, ay + (by - ay) * t + sy * w, z0 + (z1 - z0) * t];
  };
  const faces = [[[1, 1], [-1, 1], near], [[1, 1], [1, -1], near], [[-1, -1], [1, -1], far], [[-1, -1], [-1, 1], far]];
  for (const [a, b, list] of faces) {
    for (const c of [a, b]) list.push(seg(pt(...c, 0), pt(...c, 1)));
    for (let i = 0; i < panels.length - 1; i++) {
      const [t0, t1] = [panels[i], panels[i + 1]];
      list.push(seg(pt(...a, t0), pt(...b, t1)), seg(pt(...b, t0), pt(...a, t1)), seg(pt(...a, t1), pt(...b, t1)));
    }
  }
  return { near: near.join(""), far: far.join(""), pt };
}
const ARMS = [[0.62, 36, 20], [0.8, 26]];
const STRING = 13;
const HANG = [];
function tower(name, x, height) {
  const zb = BANK;
  const waist = zb + height * 0.6;
  const low = lattice(x, TY, x, TY, zb, waist, 10.5, 3.9, [0, 0.24, 0.45, 0.63, 0.78, 0.9, 1]);
  const high = lattice(x, TY, x, TY, waist, zb + height, 3.9, 0.9, [0, 0.16, 0.31, 0.46, 0.61, 0.76, 0.88, 1]);
  const feet = [];
  for (const [sx, sy] of byDepth([[-1, -1], [1, -1], [-1, 1], [1, 1]])) feet.push(S(k.slabOf({ x: x + sx * 10.5 - 2.6, y: TY + sy * 10.5 - 2.6, w: 5.2, d: 5.2, r: 0.6 }, zb, 2.6, P, 2), { tone: "mid" }));
  const armsNear = [];
  const strings = [];
  const attach = [];
  for (const [f, ...spans] of ARMS) {
    const z = zb + height * f;
    const span = spans[0];
    const w = 3.6 - (f - 0.6) * 7;
    for (const s of [-1, 1]) {
      const tip = [x, TY + s * span, z + 1.5];
      const roots = [[x - w, TY + s * w, z], [x + w, TY + s * w, z], [x - w, TY + s * w, z + 9], [x + w, TY + s * w, z + 9]];
      for (const root of roots) armsNear.push(seg(root, tip));
      for (let i = 1; i < 6; i++) {
        const t = i / 6;
        const t2 = (i + 0.9) / 6;
        const p = roots.map((q) => G.lerp3(q, tip, t));
        const q2 = roots.map((q) => G.lerp3(q, tip, Math.min(1, t2)));
        armsNear.push(seg(p[1], p[3]), seg(p[3], q2[1]), seg(p[0], p[1]));
      }
      for (const sp of spans) {
        const y = TY + s * sp;
        const top = [x, y, z + (sp === span ? 1.5 : 0.6)];
        const bottom = [x, y, top[2] - STRING];
        strings.push(L(seg(top, bottom), { tone: "hi", free: true }));
        for (let i = 0; i < 6; i++) strings.push(`<path class="shed" d="${k.ring(x, y, 1.75, top[2] - 2.4 - i * 1.6, P, 10)}"/>`);
        attach.push([y, bottom[2]]);
      }
    }
  }
  attach.sort((a, b) => a[0] - b[0]);
  HANG.push({ x, attach, peak: zb + height });
  put(name, "solid", "tavvezetek", [x, TY, zb + height / 2], `<path class="iso-halo thin" d="${k.haloOf({ x: x - 14, y: TY - 14, w: 28, d: 28, r: 4 }, zb, 0.5, P)}"/>${feet.join("")}${L(low.far + high.far, { tone: "lo", free: true })}${L(low.near + high.near, { tone: "mid", free: true })}${L(armsNear.join(""), { tone: "mid", free: true })}${strings.join("")}`, [A.prism(XF, [[TY - 12, zb], [TY + 12, zb], [TY + 4, waist], [TY + 36, waist + 4], [TY + 2, zb + height], [TY - 2, zb + height], [TY - 36, waist + 4], [TY - 4, waist]], x - 4, x + 4, { name })]);
}
function gantry(name, unit, x, z, ys, attachY) {
  const beamY0 = ys[0];
  const beamY1 = ys[ys.length - 1];
  const parts = [];
  for (const y of ys) {
    const col = lattice(x, y, x, y, BANK, z, 3.4, 1.6, [0, 0.2, 0.38, 0.55, 0.7, 0.85, 1]);
    parts.push(S(k.slabOf({ x: x - 4.5, y: y - 4.5, w: 9, d: 9, r: 0.6 }, BANK, 2, P, 2), { tone: "mid" }), L(col.far, { tone: "lo", free: true }), L(col.near, { tone: "mid", free: true }));
  }
  const b = [];
  const n = 14;
  const c = [[-1.6, 0], [1.6, 0], [-1.6, 4.4], [1.6, 4.4]];
  for (const [dx, dz] of c) b.push(seg([x + dx, beamY0, z + dz], [x + dx, beamY1, z + dz]));
  for (let i = 0; i < n; i++) {
    const ya = beamY0 + ((beamY1 - beamY0) * i) / n;
    const yb = beamY0 + ((beamY1 - beamY0) * (i + 1)) / n;
    const [z0, z1] = i % 2 ? [0, 4.4] : [4.4, 0];
    b.push(seg([x + 1.6, ya, z + z0], [x + 1.6, yb, z + z1]), seg([x - 1.6, ya, z + 4.4], [x + 1.6, yb, z + 4.4]));
  }
  parts.push(L(b.join(""), { tone: "mid", free: true }));
  put(name, "solid", unit, [x, (beamY0 + beamY1) / 2, z], parts.join(""), [A.box([x - 3.4, beamY0 - 4, BANK], [x + 3.4, beamY1 + 4, z + 4.4], { name })]);
  return attachY.map((y) => [y, z]);
}
const GX = 930;
const G1 = gantry("gantry.a", "kapcsolo", GX, 156, [80, 122, 166], [84, 98, 112, 132, 146, 160]);
tower("tower.a", 1000, 150);
tower("tower.b", 1092, 150);
const EX = 1166;
const G2 = gantry("gantry.b", "fogyaszto", EX, 140, [80, 122, 166], [84, 98, 112, 132, 146, 160]);
const spans = [{ x: GX, attach: G1 }, ...HANG, { x: EX, attach: G2 }];
const sagLine = (a, b, sag, n = 18) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * sag * t * (1 - t)];
});
const CONDUCTORS = [];
for (let c = 0; c < 6; c++) {
  let whole = [];
  for (let i = 0; i < spans.length - 1; i++) {
    const a = spans[i];
    const b = spans[i + 1];
    const line = sagLine([a.x, a.attach[c][0], a.attach[c][1]], [b.x, b.attach[c][0], b.attach[c][1]], i === 1 ? 15 : 9);
    whole = whole.concat(i ? line.slice(1) : line);
    put(`wire.${c}.${i}`, "solid", "tavvezetek", line[9], L(poly(line, false), { tone: "mid", free: true }), [A.tube(line, 0.3, { name: `wire.${c}` })]);
  }
  CONDUCTORS.push(whole);
}
for (let i = 0; i < HANG.length - 1; i++) {
  const line = sagLine([HANG[i].x, TY, HANG[i].peak], [HANG[i + 1].x, TY, HANG[i + 1].peak], 9);
  put("wire.earth", "solid", "tavvezetek", line[9], L(poly(line, false), { tone: "lo", free: true }), [A.tube(line, 0.3, { name: "wire.earth" })]);
}
HVY.forEach((y, i) => {
  const target = G1[3 + i];
  const line = sagLine([904, y, 142], [GX, target[0], target[1]], 3, 8);
  put("yard.drop", "solid", "kapcsolo", line[4], L(poly(line, false), { tone: "mid", free: true }), [A.tube(line, 0.3, { name: "yard.drop" })]);
});

{
  const tank = { x: 1182, y: 132, w: 24, d: 22, r: 1.4 };
  box("end.pad", "solid", "fogyaszto", [1174, 122, BANK], [1214, 164, BANK + 2], { tone: "mid" }, { r: 2, steps: 3 });
  put("end.tank", "solid", "fogyaszto", [1194, 143, 94], S(k.slabOf(tank, BANK + 2, 20, P, 3, 0.6), { tone: "hi", inner: L(k.sideSeam(tank, BANK + 18, P, 3), { tone: "lo" }) }), [A.slab(tank, BANK + 2, 20, { name: "end.tank" }, 3)]);
  for (let i = 0; i < 5; i++) box("end.fin", "solid", "fogyaszto", [1184.5 + i * 4, 154, BANK + 5], [1186.4 + i * 4, 159, BANK + 18], { tone: "hi" }, { r: 0.3 });
  for (const y of [136, 143, 150]) turned("end.bush", "solid", "fogyaszto", up(1188, y, BANK + 22), bushing(15, 2, 4), { tone: "hi" });
  for (const y of [136, 143, 150]) turned("end.bush", "solid", "fogyaszto", up(1200, y, BANK + 22), bushing(8, 1.7, 2), { tone: "hi" });
  [[136, 3], [143, 4], [150, 5]].forEach(([y, c]) => {
    const line = sagLine([EX, G2[c][0], G2[c][1]], [1188, y, BANK + 37], 2, 8);
    put("end.drop", "solid", "fogyaszto", line[4], L(poly(line, false), { tone: "mid", free: true }), [A.tube(line, 0.3, { name: "end.drop" })]);
  });
  const block = (name, x0, y0, x1, y1, h, cols, rows, side) => {
    const plan = { x: x0, y: y0, w: x1 - x0, d: y1 - y0, r: 0.6 };
    const panes = [];
    const lit = [];
    const w = (x1 - x0) / cols;
    const hh = (h - 8) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = x0 + w * (i + 0.25);
      const z = BANK + 5 + hh * (j + 0.15);
      const d = poly([[a, y1, z], [a + w * 0.5, y1, z], [a + w * 0.5, y1, z + hh * 0.6], [a, y1, z + hh * 0.6]]);
      ((i * 5 + j * 3) % 4 ? panes : lit).push(d);
    }
    const ws = (y1 - y0) / side;
    for (let i = 0; i < side; i++) for (let j = 0; j < rows; j++) {
      const a = y0 + ws * (i + 0.25);
      const z = BANK + 5 + hh * (j + 0.15);
      const d = poly([[x1, a, z], [x1, a + ws * 0.5, z], [x1, a + ws * 0.5, z + hh * 0.6], [x1, a, z + hh * 0.6]]);
      ((i * 3 + j * 5) % 4 ? panes : lit).push(d);
    }
    put(name, "solid", "fogyaszto", [(x0 + x1) / 2, (y0 + y1) / 2, BANK + h / 2], S(k.slabOf(plan, BANK, h, P, 2, 0.8), { tone: "hi" }) + `<path class="pane" d="${panes.join("")}"/><path class="pane city" d="${lit.join("")}"/>` + L(panes.join("") + lit.join(""), { tone: "lo" }) + L(k.planOutline(k.insetPlan(plan, 2.4), BANK + h, P, 2), { tone: "faint" }), [A.slab(plan, BANK, h, { name }, 2)]);
  };
  block("city.a", 1184, 34, 1212, 60, 74, 4, 8, 3);
  block("city.b", 1222, 40, 1250, 70, 52, 4, 5, 4);
  block("city.c", 1184, 74, 1210, 100, 40, 3, 4, 3);
  block("city.d", 1224, 88, 1252, 116, 30, 4, 3, 3);
  box("city.lift", "solid", "fogyaszto", [1192, 40, BANK + 74], [1201, 50, BANK + 80], { tone: "mid" });
  const hx = 1226;
  const roof = [[hx - 2, BANK + 14], [hx + 24, BANK + 14], [hx + 11, BANK + 25]];
  for (const y0 of [134]) {
    box("city.house", "solid", "fogyaszto", [hx, y0, BANK], [hx + 22, y0 + 22, BANK + 14], { tone: "hi" }, { r: 0, extra: `<path class="pane city" d="${poly([[hx + 4, y0 + 22, BANK + 5], [hx + 9, y0 + 22, BANK + 5], [hx + 9, y0 + 22, BANK + 11], [hx + 4, y0 + 22, BANK + 11]])}${poly([[hx + 22, y0 + 5, BANK + 5], [hx + 22, y0 + 10, BANK + 5], [hx + 22, y0 + 10, BANK + 11], [hx + 22, y0 + 5, BANK + 11]])}"/>` + L(poly([[hx + 13, y0 + 22, BANK], [hx + 18, y0 + 22, BANK], [hx + 18, y0 + 22, BANK + 10], [hx + 13, y0 + 22, BANK + 10]]), { tone: "mid" }) });
    wall("city.roof", "solid", "fogyaszto", roof, y0 - 2, y0 + 24, { tone: "hi" });
  }
  const mains = sagLine([1200, 143, BANK + 30], [1226, 145, BANK + 16], 2, 8);
  put("end.main", "solid", "fogyaszto", mains[4], L(poly(mains, false), { tone: "mid", free: true }), [A.tube(mains, 0.3, { name: "end.main" })]);
}

function tree(x, y, z, s, kind, unitKind) {
  const F = up(x, y, z);
  const shadow = `<path class="iso-halo thin" d="${k.haloOf({ x: x - 6 * s, y: y - 6 * s, w: 12 * s, d: 12 * s, r: 6 * s }, z, 0.2, P)}"/>`;
  const trunk = S(G.solidOf([[0, 0.9 * s], [5 * s, 0.8 * s]], F, P, { steps: 12 }), { tone: "mid" });
  let crown = "";
  let shape;
  if (kind) {
    crown = [[4, 7.4, 11], [10, 6, 10.5], [16, 4.4, 10]].map(([z0, r, h]) => S(G.solidOf([[z0 * s, r * s], [(z0 + h) * s, 0.2]], F, P, { steps: 8 }), { tone: "mid", crease: "none" })).join("");
    shape = A.solid(F, [[0, 1 * s], [4 * s, 1 * s], [4 * s, 7.4 * s], [26 * s, 0.3]], { name: "tree" });
  } else {
    crown = S(G.solidOf([[5 * s, 3.2 * s], [9.5 * s, 7.2 * s], [15 * s, 6.4 * s], [19 * s, 2.6 * s]], F, P, { steps: 7 }), { tone: "mid", crease: "faint" });
    shape = A.solid(F, [[0, 1 * s], [5 * s, 1 * s], [5 * s, 3.2 * s], [9.5 * s, 7.2 * s], [15 * s, 6.4 * s], [19 * s, 2.6 * s]], { name: "tree" });
  }
  put("tree", unitKind, null, [x, y, z + 12 * s], shadow + trunk + crown, [shape]);
}
for (const [x, y, s, c] of [[528, 32, 1.1, 1], [552, 50, 0.9, 1], [580, 30, 1.2, 1], [612, 46, 1, 0], [644, 32, 1.1, 1], [676, 52, 0.95, 1], [706, 34, 1.1, 0], [734, 58, 0.9, 1], [772, 42, 1.15, 1], [798, 66, 0.95, 0], [836, 36, 1.1, 1], [866, 60, 1, 1], [902, 40, 1.2, 0], [944, 50, 1, 1], [968, 34, 1.1, 1], [1040, 44, 1.15, 1], [1062, 66, 0.9, 0], [1132, 40, 1.1, 1], [1150, 62, 0.9, 1], [962, 168, 0.8, 0], [1046, 170, 0.85, 1], [1062, 160, 0.7, 1], [1136, 172, 0.85, 0], [1218, 176, 0.6, 1]]) tree(x, y, BANK, s, c, "solid");
for (const [x, y, s, c, z] of [[30, 40, 1.1, 1, 206], [32, 74, 0.9, 1, 206], [28, 112, 1.1, 0, 206], [32, 150, 1, 1, 206]]) tree(x, y, z, s, c, "body");
for (const [x, y, s, c, z] of [[30, 206, 1.05, 1, 206], [32, 240, 0.9, 0, 206], [29, 266, 1.05, 1, 206]]) tree(x, y, z, s, c, "shell");

{
  const x = 34;
  const y = 291;
  const plan = { x: x - 4, y: y - 1.6, w: 8, d: 3.2, r: 0.4 };
  const m = (z) => ((z - TW) / (WL - TW)) * 90;
  const marks = [];
  const major = [];
  for (let v = -10; v <= 95; v += 5) {
    const z = TW + (v / 90) * (WL - TW);
    (v % 10 ? marks : major).push(seg([x - 4, y + 1.6, z], [x - 4 + (v % 10 ? 2.6 : 4.6), y + 1.6, z]));
  }
  void m;
  const flag = (z) => poly([[x - 4, y + 1.6, z], [x - 9, y + 1.6, z + 2.4], [x - 9, y + 1.6, z - 2.4]]);
  box("staff.foot", "solid", "esomagassag", [x - 8, y - 4, 0], [x + 8, y + 4, 2.6], { tone: "mid" });
  put("staff", "solid", "esomagassag", [x, y, 104], S(k.slabOf(plan, 2.6, 206, P, 2), { tone: "hi", inner: "" }) + L(marks.join(""), { tone: "mid" }) + L(major.join(""), { tone: "hi" }) + `<path class="flag" d="${flag(WL)}${flag(TW)}"/>` + k.faceTextSvg(k.sideMatrix([x - 11, y + 1.6], WL - 2.4, P, "left"), "felvíz", { anchor: "end", size: 9, tone: "hi" }) + k.faceTextSvg(k.sideMatrix([x - 11, y + 1.6], TW - 2.4, P, "left"), "alvíz", { anchor: "end", size: 9, tone: "hi" }) + k.faceTextSvg(k.sideMatrix([x - 7, y + 1.6], (WL + TW) / 2 - 2, P, "left"), "H = 90 m", { anchor: "end", size: 10, tone: "hi" }), [A.slab(plan, 2.6, 206, { name: "staff" }, 2)], { bias: 1 });
}

const VISIBLE = { solid: "KMX", body: "KMX", shell: "KX", cut: "M", inner: "MX", xray: "X", raw: "MX" };
const together = (a, b) => {
  if (a.kind === "xray" || b.kind === "xray") return false;
  if (a.kind === "shell" || b.kind === "shell") {
    const o = a.kind === "shell" ? b : a;
    return VISIBLE[o.kind].includes("K") || o.kind === "shell";
  }
  return true;
};
const t0 = Date.now();
A.settle(R, P, { skip: (a, b) => A.sameRun(a, b) || !together(a, b), step: 0.5 });
R.items.sort((a, b) => a.key - b.key);
console.log(`items ${R.items.length} · settle ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const N = 72;
function lane(points, speed) {
  const pts = G.resample(points, 3);
  const total = G.pathLength(pts);
  const cum = [0];
  let time = 0;
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = G.len3(G.sub3(pts[i], pts[i - 1]));
    s += d;
    time += d / speed(s / total);
    cum.push(time);
  }
  const out = [];
  let j = 0;
  for (let i = 0; i <= N; i++) {
    const t = (time * i) / N;
    while (j < cum.length - 2 && cum[j + 1] < t) j++;
    const f = (t - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const p = at(G.lerp3(pts[j], pts[j + 1], Math.min(1, Math.max(0, f))));
    out.push(r1(p[0]), r1(p[1]));
  }
  return { t: r1(time * 100) / 100, p: out };
}
const FLOWS = [];
const flow = (id, phase, style, lanes, density, options = {}) => FLOWS.push({ id, phase, style, lanes, density, ...options });
const jitter = (i) => ((i * 0.6180339) % 1) * 2 - 1;

flow("intake", 1, "water", Array.from({ length: 15 }, (_, i) => {
  const y = 162 + (i % 5) * 5.4;
  const z = 112 + Math.floor(i / 5) * 17;
  const far = 130 + 26 * jitter(i + 1);
  return lane([[Math.max(far, 118), y - 4 + jitter(i) * 9, z + 26 + 12 * jitter(i + 3)], [205, y + jitter(i) * 5, z + 6], [240, y, z], [262, YA + (y - YA) * 0.5, 130 + (z - 130) * 0.62]], (t) => 14 + 40 * t * t);
}), 5);
const lanesIn = (n) => Array.from({ length: n }, (_, i) => {
  const a = i * 2.399963;
  const q = Math.sqrt((i + 0.5) / n) * 0.8;
  return [q * Math.cos(a), q * Math.sin(a)];
});
const pipeSpeed = (s) => 44 * (18.5 / pipeR(s)) ** 2;
flow("pipe", 2, "water", lanesIn(16).map(([u, w]) => {
  const pts = [];
  for (let s = 0; s <= PIPE_L; s += 4) {
    const { c, n, r } = pipeAt(s);
    pts.push([c[0] + n[0] * u * r, c[1] + w * r * 0.6, c[2] + n[2] * u * r]);
  }
  return lane(pts, (t) => pipeSpeed(t * PIPE_L));
}), 7);
flow("scroll", 3, "water", Array.from({ length: 16 }, (_, i) => {
  const leave = 0.06 + (0.86 * i) / 15;
  const f = 0.86 - 0.62 * ((i * 7) % 16) / 16;
  const pts = [];
  for (let t = 0; t <= leave; t += 0.012) {
    const a = scrollA(t);
    const drift = f + (0.05 - f) * Math.max(0, (t / leave - 0.55) / 0.45);
    pts.push(polar(R_IN + 1 + 2 * a * Math.max(0.05, drift), TH(t), BANK + 0.5));
  }
  const th = TH(leave);
  for (let j = 1; j <= 14; j++) {
    const q = j / 14;
    pts.push(polar(29 - 18 * q, th - 1.15 * q - 0.1, BANK + 1.5 - 7 * q * q));
  }
  return lane(pts, (t) => 88 + 40 * t);
}), 5, { mask: "generator" });
flow("draft", 4, "water", Array.from({ length: 12 }, (_, i) => {
  const outer = DT_OUT.map(([x, z]) => [x, C[1], z]);
  const inner = DT_IN.map(([x, z]) => [x, C[1], z]);
  const lo = G.pathLength(outer);
  const li = G.pathLength(inner);
  const pts = [];
  const phase = (i / 12) * Math.PI * 2;
  for (let j = 0; j <= 50; j++) {
    const t = j / 50;
    const a = G.pointAlong(outer, lo * t);
    const b = G.pointAlong(inner, li * t);
    const swirl = Math.max(0, 1 - t * 1.6);
    const w = 0.5 + 0.4 * (swirl * Math.cos(phase - t * 11) + (1 - swirl) * jitter(i + 2));
    pts.push(G.lerp3(a, b, w));
  }
  const last = pts[pts.length - 1];
  for (let j = 1; j <= 16; j++) {
    const t = j / 16;
    const amp = 5 * Math.sin(Math.PI * t);
    pts.push([last[0] + 86 * t, C[1] + 0.2, last[2] + (30 + 9 * jitter(i + 5)) * t * t * 0.9 + amp * Math.sin(t * 9 + i)]);
  }
  return lane(pts, (t) => 92 - 66 * Math.min(1, t * 1.15));
}), 5, { mask: "scroll" });
{
  const eddies = [];
  for (let i = 0; i < 5; i++) {
    const c = [694 + i * 13, 36 + (i % 2) * 14];
    const pts = [];
    for (let j = 0; j <= 30; j++) {
      const a = (j / 30) * Math.PI * 3.2 + i;
      const r = 7.5 * (1 - j / 38);
      pts.push([c[0] + r * Math.cos(a) + j * 0.35, C[1] + 0.3, c[1] - r * 0.8 * Math.sin(a)]);
    }
    eddies.push(lane(pts, () => 16));
  }
  flow("eddy", 4, "eddy", eddies, 3);
}
flow("river", 4, "river", Array.from({ length: 13 }, (_, i) => {
  const f = i / 12;
  const y = 206 + 68 * f;
  return lane([[690 + 30 * f, 120 + 104 * f, TW + 0.2], [742 + 10 * f, 176 + 56 * f, TW + 0.2], [800, y - 6 * (1 - f), TW + 0.2], [960, y + 3, TW + 0.2], [1110, y - 2, TW + 0.2], [1258, y, TW + 0.2]], () => 26);
}), 9);
flow("strip", 4, "river", Array.from({ length: 5 }, (_, i) => lane([[508, 246 + i * 7.5, TW + 0.2], [640, 247 + i * 7.3, TW + 0.2], [762, 250 + i * 6.6, TW + 0.2]], () => 24)), 5, { calm: true });
flow("spill", 0, "spill", BAYS.flatMap(([ya, yb]) => Array.from({ length: 11 }, (_, i) => {
  const y = ya + 3 + ((yb - ya - 6) * i) / 10;
  const pts = OGEE.filter(([x]) => x > 284).map(([x, z]) => [x, y + 0.6 * Math.sin(x * 0.2 + i), z + 2.4]);
  return lane([...pts, [468, y + jitter(i) * 3, 52], [482, y + jitter(i + 4) * 5, TW]], (t) => 26 + 150 * Math.sqrt(t));
})), 7);
flow("foam", 0, "foam", Array.from({ length: 22 }, (_, i) => {
  const y = 28 + (i * 76) / 21;
  const x = 428 + 10 * jitter(i * 3);
  return lane([[x, y, TW], [x + 12, y + 3 * jitter(i), TW + 7 + 5 * jitter(i + 9)], [x + 30, y + 6 * jitter(i + 2), TW + 1]], () => 34);
}), 4);
flow("wash", 0, "spill", Array.from({ length: 9 }, (_, i) => {
  const f = i / 8;
  return lane([[446 + 40 * f, 60 + 30 * (1 - f), TW + 0.2], [452 + 44 * f, 150, TW + 0.2], [456 + 42 * f, 226 + 6 * f, TW + 0.2], [500, 256 - 10 * f, TW + 0.2], [560, 272 - 26 * f, TW + 0.2], [760, 274 - 26 * f, TW + 0.2], [1000, 276 - 44 * f, TW + 0.2], [1258, 276 - 44 * f, TW + 0.2]], () => 44);
}), 12, { hideAt: "pipe" });
flow("ladder", 0, "ladder", [lane(Array.from({ length: 13 }, (_, i) => [[332 + i * 14.6, 271 + (i % 2 ? -5 : 5), 190 - Math.max(0, i - 0) * 10.6 + 0.4], [344 + i * 14.6, 271 + (i % 2 ? -5 : 5), 190 - i * 10.6 + 0.4]]).flat().slice(0, 24), () => 24)], 14, { shell: true });

const wavesOn = [];
const waveRow = (pts, phase) => wavesOn.push({ phase, p: pts.map((q) => at(q).map(r1)).flat() });
for (let i = 0; i < 15; i++) {
  const y = 30 + i * 17.3;
  const x0 = Math.max(shoreAt(y, WL - 1) + 5, 50) + ((i * 37) % 60);
  const x1 = 256 - ((i * 53) % 70);
  const pts = [];
  for (let x = x0; x <= x1; x += 5) pts.push([x, y, WL + 0.2]);
  waveRow(pts, i * 1.3);
  wavesOn[wavesOn.length - 1].front = y > YA;
}

const ELEC = {};
const e3 = (pts) => pts.map((p) => at(p).map(r1)).flat();
ELEC.low = e3(G.fillet([[606, 150, 163], [614, 150, 166], [622, 154, 152], [628, 154, BUSZ + 2.4], [676, 154, BUSZ + 2.4], [788, 154, BUSZ + 2.4], [788, 154, 120]], 5, 6));
const cond = CONDUCTORS[5];
ELEC.high = e3([[788, 154, 120], [800, 156, 121], [818, 158, 121], [818, 158, 149], [826, 158, 151.6], [858, 158, BZ + 1], [884, 158, BZ + 1], [904, 158, 142], ...sagLine([904, 158, 142], [GX, G1[5][0], G1[5][1]], 3, 8).slice(1), ...cond.slice(1), ...sagLine([EX, G2[5][0], G2[5][1]], [1188, 150, BANK + 37], 2, 8).slice(1), [1188, 150, 103], [1200, 150, 103], [1200, 150, BANK + 30], [1226, 145, BANK + 16]]);

const hullOf = (names) => {
  const pts = [];
  for (const item of R.items) if (names.includes(item.name)) for (const s of item.shapes) {
    const b = A.footprintOf(s, A.cameraBasis(P));
    void b;
  }
  return pts;
};
void hullOf;
const generatorMask = (() => {
  const pts = [];
  for (const [r, z] of [[37.5, 118], [37.5, 166], [9, 183]]) for (let i = 0; i < 40; i++) pts.push(at(polar(r, (i / 40) * Math.PI * 2, z)));
  const shaft = [];
  for (const z of [84, 128]) for (let i = 0; i < 20; i++) shaft.push(at(polar(5, (i / 20) * Math.PI * 2, z)));
  return [G.hullOf(pts), G.hullOf(shaft)].map((h) => h.map((q) => q.map(r1)));
})();
const scrollMask = (() => {
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const c = scrollC(t);
    const a = scrollA(t) + 1.6;
    for (let j = 0; j <= 10; j++) {
      const phi = (j / 10) * Math.PI;
      pts.push(at([c[0] + a * Math.cos(phi) * Math.cos(TH(t)), c[1] + a * Math.cos(phi) * Math.sin(TH(t)), c[2] - a * Math.sin(phi)]));
    }
  }
  return [G.hullOf(pts).map((q) => q.map(r1))];
})();
const buildingMask = (() => {
  const pts = [];
  for (const x of [PH.x0 - 4, PH.x1 + 4]) for (const y of [PH.y0 - 4, PH.y1 + 4]) for (const z of [0, PH.top]) pts.push(at([x, y, z]));
  return [G.hullOf(pts).map((q) => q.map(r1))];
})();
const pipeMask = (() => {
  const top = [];
  const low = [];
  for (let s = sOfX(383); s <= sOfX(505); s += 6) {
    const { c, r } = pipeAt(s);
    const q = at(c);
    const h = (r + 2) * KS;
    const a = at(G.pointAlong(PIPE, Math.min(PIPE_L, s + 1)));
    const len = Math.hypot(a[0] - q[0], a[1] - q[1]) || 1;
    const nx = -(a[1] - q[1]) / len;
    const ny = (a[0] - q[0]) / len;
    top.push([q[0] - nx * h, q[1] - ny * h]);
    low.push([q[0] + nx * h, q[1] + ny * h]);
  }
  return [[...top, ...low.reverse()].map((q) => q.map(r1))];
})();

const openMask = [
  [[damX(TW), YA, TW], [505, YA, TW], [505, 262, TW], [damX(TW), 262, TW]],
  [[PH.x1, C[1], TW], [760, C[1], TW], [760, 240, TW], [PH.x1, 240, TW]],
].map((q) => q.map((p) => at(p).map(r1)));

const boxes = {};
for (const item of R.items) {
  const units = new Set([...(item.unit ? [item.unit] : []), ...[...item.svg.matchAll(/data-u="([a-z]+)"/g)].map((m) => m[1])]);
  for (const u of units) {
    let svg = item.svg;
    if (item.raw) svg = [...item.svg.split(/(?=<g class="it )/)].filter((s) => s.includes(`data-u="${u}"`)).join("");
    const b = A.markupBox(svg);
    if (!b) continue;
    const v = Array.isArray(b) ? b : [b.x0 ?? b.minX, b.y0 ?? b.minY, b.x1 ?? b.maxX, b.y1 ?? b.maxY];
    const o = boxes[u];
    boxes[u] = o ? [Math.min(o[0], v[0]), Math.min(o[1], v[1]), Math.max(o[2], v[2]), Math.max(o[3], v[3])] : v;
  }
}
for (const u of Object.keys(boxes)) boxes[u] = boxes[u].map((v) => Math.round(v));

const main = R.items.map((item) => (item.raw ? item.svg : wrap(item.kind, item.unit, item.svg))).join("");
const svg = (body, cls, label) => `<svg class="iso-svg ${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"${label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"'}>${body}</svg>`;
const fillOf = (names) => R.items.filter((i) => names.includes(i.name)).map((i) => [...i.svg.matchAll(/class="iso-fill" d="([^"]+)"/g)].map((m) => m[1]).join(""));
const ERASE = fillOf(["spill.pier.1", "spill.pier.2", "spill.bridge", "dam.body"]);
const DATA = { erase: ERASE, W, H, P, parts: PARTS_DATA, flows: FLOWS, waves: wavesOn, elec: ELEC, masks: { open: openMask, scroll: scrollMask, generator: generatorMask, building: buildingMask, pipe: pipeMask }, boxes, units: UNITS, phases: PHASES, gate: k.axisVector(P, [0, 0, 44]), spillGate: k.axisVector(P, [0, 0, 15]) };
const read = (f) => readFileSync(join(HERE, f), "utf8");
const strip = (f) => read(f).replace(/^export /gm, "").replace(/^import .*$/gm, "");
const html = read("page.html")
  .replace("/*CSS*/", () => k.ISO_CSS + read("ui.css"))
  .replace("<!--BASE-->", () => svg(base.join(""), "layer-base"))
  .replace("<!--MAIN-->", () => svg(main, "layer-main", "Duzzasztógátas vízerőmű izometrikus modellje: tározó, gát, nyomócső, gépház, főtranszformátor, 400 kV-os távvezeték és fogyasztó"))
  .replace("/*DATA*/", () => `const DATA=${JSON.stringify(DATA)};`)
  .replace("/*JS*/", () => `${kitScript()}\n${strip("model.mjs")}\n${strip("parts.mjs")}\n${read("live.js")}`.replace(/<\/(script)/gi, "<\\/$1"))
  .replace('data-theme="dark"', `data-theme="${THEME}"`);
const out = process.env.HYDRO_OUT ?? join(HERE, THEME === "light" ? "hydro-plant-light.html" : "hydro-plant.html");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(out, `${Math.round(html.length / 1024)} KB`, "paths", (html.match(/<path/g) ?? []).length, "boxes", Object.keys(boxes).join(","));
A.auditOrExit(R, P, { ground: () => false });
