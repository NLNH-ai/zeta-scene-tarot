import assert from "node:assert/strict";
import test, { after, beforeEach, mock } from "node:test";
import { setImmediate } from "node:timers/promises";

const panel = "chrome-extension://test/panel.html";
const menuId = "zeta-scene-prop";
const selection = {
  menuItemId: menuId,
  pageUrl: "https://zeta-ai.io/ko/rooms",
};

// 실제 서비스 워커의 이벤트 등록부터 확인하되 브라우저나 네트워크를 사용하지 않는다.
const handlers = {};
const event = (name) => ({
  addListener(fn) {
    handlers[name] = fn;
  },
});
const contextMenus = {
  onClicked: event("click"),
  removeAll: (done) => done(),
  create: mock.fn(),
};
const runtime = {
  getURL: (path) => "chrome-extension://test/" + path,
  onInstalled: event("install"),
  onMessage: event("receive"),
};
const sidePanel = { setPanelBehavior: mock.fn() };
globalThis.chrome = { contextMenus, runtime, sidePanel };
await import("../extension/worker.js");
after(() => {
  delete globalThis.chrome;
});

beforeEach((t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  t.after(() => t.mock.timers.tick(10000));
  runtime.sendMessage = t.mock.fn(async () => {});
  sidePanel.open = t.mock.fn(async () => {});
});

function pick(selectionText, windowId = 1) {
  handlers.click({ ...selection, selectionText }, { windowId });
}

function take(windowId = 1, url = panel, type = "take-pick") {
  let reply;
  handlers.receive({ type, windowId }, { url }, (message) => {
    reply = message;
  });
  return reply;
}

test("제타 HTTPS 페이지에서 선택한 부분에만 메뉴를 등록한다", () => {
  handlers.install();
  const [item] = contextMenus.create.mock.calls[0].arguments;
  assert.equal(item.id, menuId);
  assert.deepEqual(item.documentUrlPatterns, ["https://zeta-ai.io/*"]);
  assert.deepEqual(item.contexts, ["selection"]);
  assert.deepEqual(sidePanel.setPanelBehavior.mock.calls[0].arguments, [
    { openPanelOnActionClick: true },
  ]);
});

test("잘못된 메뉴, 유사 도메인, HTTP, 창 정보가 없는 탭은 무시한다", () => {
  const { click } = handlers;
  for (const pageUrl of [
    undefined,
    "https://zeta-ai.io.example.org/",
    "http://zeta-ai.io/",
  ]) {
    click({ ...selection, pageUrl }, { windowId: 1 });
  }
  click({ ...selection, menuItemId: "other" }, { windowId: 1 });
  for (const tab of [undefined, {}, { windowId: "1" }, { windowId: -1 }])
    click(selection, tab);
  assert.equal(sidePanel.open.mock.callCount(), 0);
});

test("알림에 원문을 싣지 않고 해당 창 패널이 한 번만 소품을 받는다", async () => {
  pick("  낡은   열쇠 ");
  assert.deepEqual(sidePanel.open.mock.calls[0].arguments, [{ windowId: 1 }]);
  await setImmediate();
  assert.deepEqual(runtime.sendMessage.mock.calls[0].arguments, [
    { type: "pick-ready", windowId: 1 },
  ]);
  assert.equal(take(1, "chrome-extension://test/demo.html"), undefined);
  assert.equal(take(1, panel, "wrong"), undefined);
  assert.equal(take(2), null);
  pick("종이배", 2);
  assert.deepEqual(take(1), { prop: "낡은 열쇠" });
  assert.equal(take(1), null);
  assert.deepEqual(take(2), { prop: "종이배" });
});

test("패널이 늦게 열려 알림을 놓쳐도 최신 소품만 넘기고 이전 타이머가 지우지 않는다", async (t) => {
  runtime.sendMessage.mock.mockImplementation(async () => {
    throw new Error("No receiver");
  });
  pick("이전 소품");
  t.mock.timers.tick(9000);
  pick("새 소품");
  await setImmediate();
  t.mock.timers.tick(1000);
  assert.deepEqual(take(), { prop: "새 소품" });
});

test("10초 만료 시 타이머가 지연돼도 원문을 넘기지 않는다", (t) => {
  pick("리본");
  t.mock.timers.tick(10000);
  assert.equal(take(), null);
  pick("책갈피");
  t.mock.timers.setTime(Date.now() + 10000);
  assert.equal(take(), null);
});

test("과한 선택은 거절하고 패널을 열지 못한 경우 대기 목록을 비운다", async () => {
  pick("긴 대화".repeat(20));
  assert.deepEqual(take(), { prop: null });
  sidePanel.open.mock.mockImplementation(async () => {
    throw new Error("Unavailable");
  });
  pick("메모");
  await setImmediate();
  assert.equal(take(), null);
});
