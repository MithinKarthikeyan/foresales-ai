import { chromium } from "playwright";
const pages = ["/", "/analytics", "/forecast", "/assistant", "/categories", "/model", "/reports", "/settings"];
const sizes = [["desktop", 1440, 900], ["phone", 390, 844]];
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const errors = [];
for (const [name, w, h] of sizes) for (const theme of ["dark", "light"]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((t) => localStorage.setItem("foresales.prefs", JSON.stringify({ theme: t, fx3d: true, motion: true, dataset: "amazon" })), theme);
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${name}/${theme} ${page.url()} ${m.text().slice(0, 160)}`); });
  page.on("pageerror", (e) => errors.push(`${name}/${theme} ${page.url()} PAGEERROR ${e.message.slice(0, 160)}`));
  for (const p of pages) {
    await page.goto(`http://localhost:8080${p}`, { waitUntil: "networkidle" }).catch(() => {});
    if (p === "/forecast") { await page.getByRole("button", { name: /Generate/ }).click().catch(() => {}); await page.waitForTimeout(3000); }
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `screenshots/${name}-${theme}-${p === "/" ? "overview" : p.slice(1)}.png`, fullPage: false });
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");
