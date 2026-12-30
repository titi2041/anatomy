export function makeParts(iso, P, D) {
  const at = (p) => iso(p, P);
  const n1 = (v) => Math.round(v * 10) / 10;
  const path = (pts, closed = true) => pts.map((p, i) => `${i ? "L" : "M"}${n1(p[0])} ${n1(p[1])}`).join("") + (closed ? "Z" : "");
  const path3 = (pts, closed = true) => path(pts.map(at), closed);
  const TAU = Math.PI * 2;
  const [cx, cy] = D.centre;
  const pv = D.view;
  const polar = (r, a, z) => [cx + r * Math.cos(a), cy + r * Math.sin(a), z];
  const facing = (a) => Math.cos(a - pv);

  function blades(angle) {
    const { hub, rim, top, bottom, count, sweep } = D.runner;
    const list = [];
    for (let i = 0; i < count; i++) {
      const a = angle + (i / count) * TAU;
      const upper = [];
      const lower = [];
      for (let j = 0; j <= 6; j++) {
        const t = j / 6;
        const r = hub + (rim - hub) * t;
        const turn = a + sweep * t * t;
        upper.push(polar(r, turn, top + 3 - 5.5 * t * t));
        lower.push(polar(r, turn - 0.16 * (1 - t), bottom + 4.5 * (1 - t) * (1 - t)));
      }
      const mid = a + sweep * 0.36;
      list.push({ depth: facing(mid), d: path3([...upper, ...lower.reverse()]), edge: path3(upper, false) });
    }
    list.sort((p, q) => p.depth - q.depth);
    const back = list.filter((b) => b.depth < 0);
    const front = list.filter((b) => b.depth >= 0);
    return { back, front };
  }

  function vanes(opening) {
    const { r, length, z0, z1, count } = D.vanes;
    const out = { backTop: "", backSide: "", frontTop: "", frontSide: "" };
    const lean = (opening * Math.PI) / 180;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + 0.09;
      const c = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      const dir = a - Math.PI / 2 - lean;
      const u = [Math.cos(dir), Math.sin(dir)];
      const w = [-u[1], u[0]];
      const shape = [[-0.5, 0], [-0.3, 0.13], [0.05, 0.15], [0.5, 0], [0.05, -0.1], [-0.3, -0.12]].map(([s, t]) => [c[0] + (u[0] * s + w[0] * t) * length, c[1] + (u[1] * s + w[1] * t) * length]);
      const topFace = path3(shape.map(([x, y]) => [x, y, z1]));
      let side = "";
      let area = 0;
      for (let j = 0; j < shape.length; j++) {
        const [x0, y0] = shape[j];
        const [x1, y1] = shape[(j + 1) % shape.length];
        area += x0 * y1 - x1 * y0;
      }
      const sign = area > 0 ? 1 : -1;
      for (let j = 0; j < shape.length; j++) {
        const [x0, y0] = shape[j];
        const [x1, y1] = shape[(j + 1) % shape.length];
        const nx = (y1 - y0) * sign;
        const ny = -(x1 - x0) * sign;
        if (nx * Math.cos(pv) + ny * Math.sin(pv) > 0) side += path3([[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]]);
      }
      if (facing(a) < 0) {
        out.backTop += topFace;
        out.backSide += side;
      } else {
        out.frontTop += topFace;
        out.frontSide += side;
      }
    }
    return out;
  }

  function poles(angle) {
    const { r, z0, z1, count, top } = D.rotor;
    let faces = "";
    let coils = "";
    let spokes = "";
    for (let i = 0; i < count; i++) {
      const a = angle + (i / count) * TAU;
      const half = (0.31 * TAU) / count;
      const visible = [];
      for (let j = 0; j <= 6; j++) {
        const b = a - half + (2 * half * j) / 6;
        if (facing(b) > 0.02) visible.push(b);
      }
      if (visible.length > 1) {
        faces += path3([...visible.map((b) => polar(r, b, z1 - 2)), ...visible.map((b) => polar(r, b, z0 + 2)).reverse()]);
        const m0 = visible[0];
        const m1 = visible[visible.length - 1];
        for (const z of [z0 + 7, (z0 + z1) / 2, z1 - 7]) coils += path3(visible.map((b) => polar(r, b, z)), false);
        void m0;
        void m1;
      }
      spokes += path3([polar(top[0], a, z1), polar(top[1], a, z1)], false);
    }
    return { faces, coils, spokes };
  }

  function keys(angle) {
    let d = "";
    for (const { r, z0, z1, count } of D.keys) {
      for (let i = 0; i < count; i++) {
        const a = angle + (i / count) * TAU;
        if (facing(a) > 0.08) d += path3([polar(r, a, z0), polar(r, a, z1)], false);
      }
    }
    return d;
  }

  return { blades, vanes, poles, keys, polar, path3 };
}
