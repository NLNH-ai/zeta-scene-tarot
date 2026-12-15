import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

await mkdir("docs", { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 824 },
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (!r.ok()) errors.push(r.status());
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value) => (window.mockCopy = value) },
    });
  });
  await page.goto("http://127.0.0.1:4178/");
  const frame = page.frameLocator("iframe");
  const saved = async (file) => {
    await page.mouse.move(0, 0);
    await page.screenshot({ path: "docs/" + file + ".png" });
  };
  await frame.locator("[data-card]").first().waitFor();
  await page.getByRole("button", { name: "낡은 열쇠" }).click();
  await frame.locator("#prop").evaluate((e) => {
    if (e.value !== "낡은 열쇠") throw Error("소품 전달 실패");
  });
  await saved("practice");
  await frame.locator('[data-card="major-18"]').click();
  await frame.locator('[data-mode="question"]').click();
  const text = await frame.locator("#draft").inputValue();
  assert.match(text, /낡은 열쇠/);
  await frame.locator("#copy").click();
  const copied = await frame.locator("body").evaluate(() => window.mockCopy);
  assert.equal(copied, text);
  await page.locator("textarea").fill(copied);
  await page.locator("h1").click();
  await saved("draft");
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("http://127.0.0.1:4178/panel.html");
  await page.locator("[data-card]").first().waitFor();
  await saved("panel");
  await page.locator("#prop").fill("낡은 열쇠");
  await page.locator('[data-card="major-18"]').click();
  await page.locator('[data-mode="question"]').click();
  await page.locator("#picture").evaluate((img) => img.decode());
  await saved("editor");
  assert.deepEqual(errors, []);
  console.log("Demo handoff, mock clipboard, four screenshots OK.");
} finally {
  await browser.close();
}
