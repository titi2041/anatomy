export function makeParts(k, G, P, at3) {
  const V = G.viewOf(P);
  const at = (p) => k.iso(p, P);
  const S = (paths, style) => k.solidSvg(paths, style);
  const Ln = (d, style) => k.lineSvg(d, style);
  const path3 = (points, closed = false) => k.pathOf(points.map(at), closed);
  const byDepth = (list) => list.sort((a, b) => a.key - b.key).map((item) => item.svg).join("");
  const { anemo, vane, bucket } = at3;
  const CUP = 6.2;
  const ARM = 17;
  const cupProfile = [[-CUP, 0.02, 1], ...[0.35, 0.7, 1.05, 1.35].map((t) => [-CUP * Math.cos(t), CUP * Math.sin(t), 1]), [0, CUP]];

  function rotor(turn) {
    const [x, y, z] = anemo;
    const items = [];
    const hub = G.frameOf([x, y, z], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
    items.push({ key: G.dot3([x, y, z + 2], V), svg: S(G.solidOf([[-2, 2.6], [1.6, 2.6], [3.4, 1.6, 1], [4, 0.4, 1]], hub, P, { steps: 28 }), { tone: "hi" }) });
    for (let i = 0; i < 3; i++) {
      const a = turn * Math.PI * 2 + (i * Math.PI * 2) / 3;
      const out = [Math.cos(a), Math.sin(a), 0];
      const open = [Math.sin(a), -Math.cos(a), 0];
      const c = G.add3([x, y, z], G.mul3(out, ARM));
      const rod = G.frameAlong([x, y, z], out);
      items.push({ key: G.dot3(G.add3([x, y, z], G.mul3(out, 7)), V), svg: S(G.disc(2.6, ARM - CUP, 0.8, rod, P, { steps: 12 }), { tone: "mid", crease: "none" }) });
      const F = G.frameAlong(c, open);
      const facing = G.dot3(open, V) > 0;
      const mouth = facing ? `<path class="ws-mouth" d="${G.circleOf(F, 0, CUP - 0.7, P, 40)}"/>` : "";
      items.push({ key: G.dot3(c, V), svg: S(G.solidOf(cupProfile, F, P, { steps: 36, smooth: { rows: 3 } }), { tone: "hi", lit: true }) + mouth });
    }
    return byDepth(items);
  }

  function weathervane(deg) {
    const [x, y, z] = vane;
    const t = (deg * Math.PI) / 180;
    const dir = [Math.sin(t), -Math.cos(t), 0];
    const side = [-dir[1], dir[0], 0];
    const o = [x, y, z];
    const F = G.frameOf(o, dir, side, [0, 0, 1]);
    const point = (s, w = 0) => G.add3(o, [dir[0] * s, dir[1] * s, w]);
    const items = [];
    const hub = G.frameOf(o, [0, 0, 1], [1, 0, 0], [0, 1, 0]);
    items.push({ key: G.dot3([x, y, z + 1], V), svg: S(G.solidOf([[-2, 2.8], [2, 2.8], [3.4, 1.6, 1], [4, 0.4, 1]], hub, P, { steps: 28 }), { tone: "hi" }) });
    items.push({ key: G.dot3(point(9), V), svg: S(G.disc(2.8, 15, 0.9, F, P, { steps: 14 }), { tone: "mid", crease: "none" }) });
    items.push({ key: G.dot3(point(-8), V), svg: S(G.disc(-13, -2.8, 0.9, F, P, { steps: 14 }), { tone: "mid", crease: "none" }) });
    items.push({ key: G.dot3(point(19), V), svg: S(G.solidOf([[15, 2.4], [18, 2.4], [25, 0.3]], F, P, { steps: 28 }), { tone: "hi", lit: true }) });
    const fin = G.frameOf(o, side, dir, [0, 0, 1]);
    items.push({ key: G.dot3(point(-21, 2), V), svg: S(G.prismOf(fin, [[-13, -2.2], [-13, 2.2], [-22, 10], [-29, 10], [-29, -5], [-22, -5]], -0.45, 0.45, P), { tone: "hi", lit: true }) });
    return byDepth(items);
  }

  const KITE = [[-10.5, 1.6], [0, -3], [10.5, 1.6], [0, 7.4]];
  function tipper(tilt) {
    const { o, e, d } = bucket;
    const c = Math.cos(tilt), s = Math.sin(tilt);
    const u = G.add3(G.mul3(e, c), [0, 0, s]);
    const v = G.add3(G.mul3(e, -s), [0, 0, c]);
    const F = G.frameOf(o, d, u, v);
    const p = (x, y, q) => G.add3(G.add3(G.add3(o, G.mul3(u, x)), G.mul3(v, y)), G.mul3(d, q));
    const wall = (x0, y0, x1, y1) => path3([p(x0, y0, 3.2), p(x1, y1, 3.2), p(x1, y1, -3.2), p(x0, y0, -3.2)], true);
    return S(G.prismOf(F, KITE, -3.8, 3.8, P), { tone: "hi", lit: true }) +
      `<path class="ws-mouth" d="${wall(-9.3, 2.2, -0.6, 6.7)}"/><path class="ws-mouth" d="${wall(9.3, 2.2, 0.6, 6.7)}"/>` +
      Ln(path3([p(0, -3, 3.8), p(0, 7.4, 3.8)]), { tone: "lo" }) +
      S(G.disc(3.8, 5, 1.3, F, P, { steps: 20 }), { tone: "mid" });
  }
  return { rotor, weathervane, tipper, KITE, CUP, ARM };
}
