const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const { mkdirSync, existsSync, renameSync, writeFileSync } = require("node:fs");
const { FPS, PHASE_SECONDS, loopSeconds, open, enter, scenes } = require("./page.cjs");

const [out, share = "0/1", only = ""] = process.argv.slice(2);
const [index, count] = share.split("/").map(Number);
const HIDE = "#head,#views,#parts,#readout,#card,#deck{visibility:hidden!important}";

async function record(page, cdp, s) {
  const seconds = s.phase == null ? loopSeconds(s.load) : PHASE_SECONDS;
  const frames = Math.round(seconds * FPS);
  const ms = (seconds * 1000) / frames;
  await enter(page, s);
  await page.evaluate(([ms, n]) => window.__step(ms, n), [ms, s.phase == null ? frames * 2 : frames]);
  const file = `${out}/${s.id}.mp4`;
  const enc = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", "24", "-level", "4.1", "-refs", "4", "-threads", "1", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "-f", "mp4", `${file}.part`], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((ok, no) => enc.on("exit", (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
  for (let i = 0; i < frames; i++) {
    await page.evaluate((ms) => window.__step(ms), ms);
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95, optimizeForSpeed: true, clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1.5 } });
    const shot = Buffer.from(data, "base64");
    if (i === 0) writeFileSync(`${out}/${s.id}.jpg`, shot);
    if (!enc.stdin.write(shot)) await new Promise((ok) => enc.stdin.once("drain", ok));
  }
  enc.stdin.end();
  await done;
  renameSync(`${file}.part`, file);
  return frames;
}
(async () => {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await open(browser, 1.5);
  const units = await page.evaluate(() => Object.keys(window.__hydro.units));
  await page.addStyleTag({ content: HIDE });
  const cdp = await page.context().newCDPSession(page);
  const list = scenes(units).filter((s) => !only || only.split(",").includes(s.id)).filter((_, i) => i % count === index);
  for (const s of list) {
    if (existsSync(`${out}/${s.id}.mp4`)) continue;
    const from = Date.now();
    const frames = await record(page, cdp, s);
    console.log(s.id, frames, `${((Date.now() - from) / 1000).toFixed(1)} s`);
  }
  await browser.close();
})();
