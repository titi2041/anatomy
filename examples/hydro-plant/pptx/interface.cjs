const { chromium } = require("playwright");
const { writeFileSync } = require("node:fs");
const { open, enter, scenes, VIEWS } = require("./page.cjs");

const measure = () => {
  const out = [];
  const px = (r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 100) / 100);
  const css = (el) => getComputedStyle(el);
  const font = (s) => ({ size: parseFloat(s.fontSize), bold: Number(s.fontWeight) >= 600, mono: /mono/i.test(s.fontFamily), color: s.color, line: parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.35 });
  const textRect = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const tops = new Set([...r.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round(q.top / 6)));
    return { rect: r.getBoundingClientRect(), lines: tops.size };
  };
  const shown = (el) => el.getClientRects().length > 0 && css(el).display !== "none";
  const panel = (id) => {
    const el = document.getElementById(id);
    if (!shown(el)) return false;
    const s = css(el);
    out.push({ kind: "panel", name: id, rect: px(el.getBoundingClientRect()), radius: parseFloat(s.borderRadius), fill: s.backgroundColor, line: s.borderTopColor });
    return true;
  };
  const text = (el, name, content = el.textContent) => {
    if (!shown(el)) return;
    const { rect, lines } = textRect(el);
    const block = el.getBoundingClientRect();
    out.push({ kind: "text", name, text: content.trim(), wrap: lines > 1, lines, rect: px(lines > 1 ? block : rect), ...font(css(el)) });
  };
  const button = (el, act) => {
    if (!shown(el)) return;
    const s = css(el);
    const icon = el.querySelector("svg");
    const label = el.querySelector("span") ?? el;
    const f = font(s);
    out.push({ kind: "button", name: act, act, rect: px(el.getBoundingClientRect()), radius: parseFloat(s.borderRadius), fill: s.backgroundColor, border: parseFloat(s.borderTopWidth) ? s.borderTopColor : null, text: label.textContent.trim(), align: s.textAlign, pad: parseFloat(s.paddingLeft), icon: icon ? px(icon.getBoundingClientRect()) : null, ...f });
  };
  const $ = (id) => document.getElementById(id);
  text(document.querySelector("#head .fig"), "fig");
  text(document.querySelector("#head h1"), "h1");
  text(document.querySelector("#head .sub"), "sub");
  panel("readout");
  for (const d of document.querySelectorAll("#readout > div")) {
    text(d.children[0], "readout-label");
    text(d.children[1], "readout-value");
  }
  if (panel("card")) {
    text($("card-name"), "card-name");
    for (const d of document.querySelectorAll("#card dl > *")) text(d, d.id || "card-label");
    button($("card-close"), "overview");
    button($("card-zoom"), "overview");
  }
  panel("views");
  for (const b of document.querySelectorAll("[data-view-set]")) button(b, `view:${b.dataset.viewSet}`);
  button($("parts-toggle"), "parts");
  button($("reset"), "overview");
  button($("live"), "live");
  if (panel("parts")) for (const b of $("parts").children) button(b, `unit:${b.dataset.unit}`);
  panel("caption");
  text($("cap-n"), "cap-n");
  text($("cap-energy"), "cap-energy");
  text($("cap-title"), "title");
  text($("cap-text"), "cap-text");
  panel("bar");
  for (const id of ["prev", "play", "next"]) button($(id), id);
  document.querySelectorAll("#steps button").forEach((b, i) => {
    button(b, `phase:${i + 1}`);
    const r = b.getBoundingClientRect();
    out.push({ kind: "track", name: `step-${i + 1}`, on: b.getAttribute("aria-current") === "step", rect: px({ left: r.left + 4, top: r.bottom - 5, width: r.width - 8, height: 2 }) });
  });
  button($("cont"), "cont");
  button($("spill"), "spill");
  const label = document.querySelector(".load label");
  const r = document.createRange();
  r.selectNode(label.firstChild);
  out.push({ kind: "text", name: "load-label", text: "Terhelés", wrap: false, lines: 1, rect: px(r.getBoundingClientRect()), ...font(css(label)) });
  text($("load-out"), "load-out");
  out.push({ kind: "slider", name: "load", rect: px($("load").getBoundingClientRect()), share: Number($("load").value) / 100 });
  for (const b of document.querySelectorAll("[data-load]")) button(b, `load:${b.dataset.load}`);
  return out;
};
const hits = () => {
  const cells = {};
  for (let y = 60; y < 632; y += 4) {
    for (let x = 4; x < 1280; x += 4) {
      const u = document.elementFromPoint(x, y)?.closest?.("[data-u]")?.dataset.u;
      if (u && window.__hydro.units[u]) (cells[u] ??= []).push([x, y]);
    }
  }
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (pts) => {
    const h = [];
    for (const p of pts) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return Object.entries(cells).filter(([, p]) => p.length > 5).map(([unit, p]) => {
    const pts = p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const hull = [...half(pts), ...half([...pts].reverse())];
    const area = Math.abs(hull.reduce((s, a, i) => s + a[0] * hull[(i + 1) % hull.length][1] - a[1] * hull[(i + 1) % hull.length][0], 0)) / 2;
    return { unit, name: window.__hydro.units[unit].name, hull, area };
  }).filter((h) => h.area > 60).sort((a, b) => b.area - a.area);
};
(async () => {
  const browser = await chromium.launch();
  const page = await open(browser, 1);
  await page.evaluate(() => {
    const live = document.createElement("button");
    live.id = "live";
    live.textContent = "Élő modell";
    document.getElementById("views").append(live);
    document.getElementById("card-zoom").textContent = "Vissza a teljes képhez";
  });
  const units = await page.evaluate(() => Object.fromEntries(Object.entries(window.__hydro.units).map(([id, u]) => [id, u.name])));
  const list = scenes(Object.keys(units));
  for (const view of VIEWS) list.push({ id: `${view}-reszek`, view, load: 100, spill: false, parts: true, video: `${view}-u100` });
  const slides = {};
  for (const s of list) {
    await enter(page, s);
    if (s.phase != null) await page.evaluate((p) => window.__hydro.setPhase(p), s.phase);
    await page.evaluate(() => window.__step(33, 60));
    slides[s.id] = { ...s, video: s.video ?? s.id, shapes: await page.evaluate(measure) };
  }
  const zones = {};
  await page.addStyleTag({ content: "#head,#views,#parts,#readout,#card,#deck{visibility:hidden!important}" });
  for (const view of VIEWS) {
    await enter(page, { view, load: 100, spill: false });
    await page.evaluate(() => window.__step(33, 200));
    zones[view] = await page.evaluate(hits);
  }
  writeFileSync(process.argv[2], JSON.stringify({ units, slides, zones }));
  console.log(Object.keys(slides).length, Object.entries(zones).map(([v, z]) => `${v}: ${z.map((h) => h.unit).join(" ")}`).join("\n"));
  await browser.close();
})();
