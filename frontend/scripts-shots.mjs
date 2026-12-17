// Screenshots for design review: node scripts-shots.mjs <folder> [pages...] [--sizes=desktop,phone,tablet] [--themes=light,dark]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d).split(",");
const rest = args.filter((a) => !a.startsWith("--"));
const out = `screenshots/${rest[0] ?? "latest"}`;
const pages = rest.slice(1).length ? rest.slice(1) : ["/", "/analytics", "/forecast", "/assistant", "/categories", "/model", "/reports", "/settings"];
const SIZES = { desktop: [1440, 900], tablet: [768, 1024], phone: [390, 844] };
const sizes = opt("sizes", "desktop,phone");
const themes = opt("themes", "light");
const full = args.includes("--full");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const errors = [];
for (const name of sizes) for (const theme of themes) {
  const [w, h] = SIZES[name];
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((t) => localStorage.setItem("foresales.prefs", JSON.stringify({ v: 2, theme: t, fx3d: true, motion: true, dataset: "amazon" })), theme);
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${name}/${theme} ${page.url()} ${m.text().slice(0, 200)}`); });
  page.on("pageerror", (e) => errors.push(`${name}/${theme} ${page.url()} PAGEERROR ${e.message.slice(0, 200)}`));
  for (const p of pages) {
    await page.goto(`http://localhost:8080${p}`, { waitUntil: "networkidle" }).catch(() => {});
    if (p === "/forecast") { await page.getByRole("button", { name: /Generate/ }).click().catch(() => {}); await page.waitForTimeout(3000); }
    await page.waitForTimeout(2200);
    await page.screenshot({ path: `${out}/${name}-${theme}-${p === "/" ? "overview" : p.slice(1).replaceAll("/", "-")}.png`, fullPage: full });
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");
