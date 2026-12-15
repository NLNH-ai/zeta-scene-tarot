import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../extension", import.meta.url));
const live = process.argv.includes("--live-zeta");
// An empty userDataDir creates a fresh temporary profile, never the user's Chrome.
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 840 },
  locale: "ko-KR",
  args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
});
context.setDefaultTimeout(6000);

async function checkWidth(page) {
  const overflow = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter((img) => img.offsetWidth)
        .map((img) => img.decode()),
    );
    return document.documentElement.scrollWidth - innerWidth;
  });
  assert.ok(overflow <= 0, `Panel overflowed by ${overflow}px`);
}

async function checkPanel(url, width) {
  const panel = await context.newPage();
  await panel.setViewportSize({ width, height: 720 });
  await panel.emulateMedia({ reducedMotion: "reduce" });
  await panel.addInitScript(() => {
    // Exercise both clipboard outcomes without touching the system clipboard.
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(text) {
          if (window.denyCopy)
            throw new DOMException("Denied", "NotAllowedError");
          window.copied = text;
        },
      },
    });
  });
  await panel.goto(url);
  const cards = panel.locator("[data-card]");
  const prop = panel.locator("#prop");
  const draft = panel.locator("#draft");
  const hand = () =>
    cards.evaluateAll((nodes) => nodes.map((n) => n.dataset.card));
  await cards.first().waitFor();
  const before = await hand();
  assert.deepEqual(before, ["major-18", "major-17", "major-00"]);
  await checkWidth(panel);

  await panel.locator("#guide").press("Enter");
  await panel.getByRole("dialog").waitFor();
  await panel.keyboard.press("Escape");
  await panel.getByRole("dialog").waitFor({ state: "hidden" });
  await prop.fill("낡은 편지");
  await cards.first().press("Enter");
  await draft.waitFor();
  assert.match(await draft.inputValue(), /낡은 편지/);
  await checkWidth(panel);

  const edited = "가장 뒤에 남은 건 이 편지 한 장이야.";
  await draft.fill(edited);
  for (const mode of ["act", "question", "line"]) {
    const choice = panel.locator(`[data-mode="${mode}"]`);
    await choice.press("Enter");
    assert.equal(await choice.getAttribute("aria-pressed"), "true");
    assert.equal(
      await panel.locator('[data-mode][aria-pressed="true"]').count(),
      1,
    );
    const value = await draft.inputValue();
    if (mode === "line") assert.equal(value, edited);
    else {
      assert.match(value, /낡은 편지/);
      assert.equal(value.endsWith("?"), mode === "question");
    }
  }

  await panel.locator("#copy").click();
  await panel.waitForFunction(() => Boolean(window.copied));
  assert.equal(await panel.evaluate(() => window.copied), edited);
  await panel.evaluate(() => {
    window.denyCopy = true;
  });
  await panel.locator("#copy").click();
  await panel.waitForFunction(() =>
    document.querySelector("#status").textContent.includes("Ctrl+C"),
  );
  assert.ok(
    await draft.evaluate(
      (field) =>
        field.selectionStart === 0 && field.selectionEnd === field.value.length,
    ),
  );
  assert.equal(await draft.inputValue(), edited);
  await prop.fill("여름*비");
  assert.equal(await prop.getAttribute("aria-invalid"), "true");
  assert.equal(await panel.locator("#copy").isDisabled(), true);
  await prop.fill("정류장");
  assert.equal(await draft.inputValue(), edited);
  await panel.locator("#restore").click();
  assert.match(await draft.inputValue(), /정류장/);
  await panel.locator("#back").click();
  await panel.locator("#clear").click();
  assert.equal(await prop.inputValue(), "");
  await panel.locator("#shuffle").click();
  const after = await hand();
  assert.equal(after.length, 3);
  assert.equal(new Set(after).size, 3);
  assert.ok(after.every((id) => !before.includes(id)));
  await checkWidth(panel);
  await panel.locator("#reset").click();
  assert.deepEqual(await hand(), before);
  await panel.close();
  console.log(`Panel ${width}px passed`);
}

async function checkDemo(url) {
  const opener = await context.newPage();
  await opener.goto(url);
  await opener.locator("#guide").click();
  const [demo] = await Promise.all([
    context.waitForEvent("page"),
    opener.locator("#demo").click(),
  ]);
  await demo.waitForURL(new URL("demo.html", url).href);
  const panel = demo.frameLocator("iframe");
  const card = panel.locator('[data-card="major-18"]');
  await card.waitFor();
  const select = async (name) => {
    await demo.getByRole("button", { name }).click();
    await demo
      .frame({ url })
      .waitForFunction(
        (value) => document.querySelector("#prop").value === value,
        name,
      );
  };
  await select("낡은 열쇠");
  await card.click();
  const draft = panel.locator("#draft");
  await draft.waitFor();
  assert.match(await draft.inputValue(), /낡은 열쇠/);
  await draft.fill("다시 써 둔 한 줄");
  await select("기차표");
  assert.equal(await draft.inputValue(), "다시 써 둔 한 줄");
  await panel.locator("#restore").click();
  assert.match(await draft.inputValue(), /기차표/);
  assert.equal(await demo.locator("textarea").inputValue(), "");
  await demo.close();
  await opener.close();
  console.log("Guide link and two demo props passed");
}

// Chrome extension pages may invoke the real API in a trusted click handler.
// This exercises native panel creation, not the OS right-click menu itself.
async function checkNative(url) {
  const driver = await context.newPage();
  await driver.goto(url);
  const windowId = await driver.evaluate(
    async () => (await chrome.windows.getCurrent()).id,
  );
  await driver.evaluate((id) => {
    document.addEventListener(
      "click",
      () => {
        window.openResult = chrome.sidePanel.open({ windowId: id });
      },
      { once: true },
    );
  }, windowId);
  await driver.locator("#guide").click();
  await driver.evaluate(() => window.openResult);
  const target = await context.newPage();
  if (live) {
    // Only the public homepage and same-origin read-only resources are needed.
    await target.route(/^https?:/, (route) => {
      const request = route.request();
      const allowed =
        request.method() === "GET" &&
        new URL(request.url()).origin === "https://zeta-ai.io";
      return allowed ? route.continue() : route.abort();
    });
    const response = await target.goto("https://zeta-ai.io/ko", {
      waitUntil: "commit",
      timeout: 25000,
    });
    assert.ok(response.ok());
    assert.equal(new URL(target.url()).origin, "https://zeta-ai.io");
  }
  await driver.waitForFunction(async (id) => {
    const panels = await chrome.runtime.getContexts({
      contextTypes: ["SIDE_PANEL"],
      windowIds: [id],
    });
    return panels.some((p) => p.documentUrl === location.href);
  }, windowId);
  console.log(
    `Native side panel detected alongside ${live ? "public Zeta" : "a blank tab"}`,
  );
}

try {
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const url = new URL("panel.html", worker.url()).href;
  const errors = [];
  context.on("weberror", (event) => errors.push(event.error().message));
  await context.route(/^https?:/, (route) => {
    errors.push("Unexpected external request");
    return route.abort();
  });
  for (const width of [320, 400]) await checkPanel(url, width);
  await checkDemo(url);
  assert.deepEqual(errors, []);
  await checkNative(url);
  if (!live) assert.deepEqual(errors, []);
} finally {
  await context.close();
}
