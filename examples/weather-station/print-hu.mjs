import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { printPdf } from "../../scripts/print.mjs";
import { PAPER } from "../../scripts/print-sheet.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WORDS = [["How it works", "Hogyan működik"], ["Not to scale", "Nem méretarányos"], ["Specification", "Adatok"], ["Close-ups", "Közelképek"], ["Parts", "Alkatrészek"], ["Drawing", "Rajz"]];
const run = spawnSync(process.execPath, [join(HERE, "../../scripts/print.mjs"), join(HERE, "sheet.mjs"), "--format", "all"], { stdio: "inherit" });
if (run.status) process.exit(run.status);
for (const [format, name, pages] of [["poster", "plakat", 1], ["drawing", "rajz", 1], ["detailed", "reszletes", 2]]) {
  const from = join(HERE, `meteo-allomas-${format}-a4`);
  const to = join(HERE, `meteo-allomas-${name}-a4`);
  let html = readFileSync(`${from}.html`, "utf8").replace('<html lang="en">', '<html lang="hu">');
  for (const [en, hu] of WORDS) html = html.replace(new RegExp(`(>[^<>]*)${en}(?=[^<>]*<)`, "g"), `$1${hu}`);
  writeFileSync(`${to}.html`, html);
  const result = printPdf(`${to}.html`, `${to}.pdf`, { png: `${to}.png`, paper: PAPER.a4, pages });
  console.log(name, result.pages, "oldal");
  if (result.pages !== pages) process.exitCode = 1;
  rmSync(`${from}.html`);
  rmSync(`${from}.pdf`);
}
