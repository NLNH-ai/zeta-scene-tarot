import { cleanProp } from "./engine.js";

const menuId = "zeta-scene-prop";
const waiting = new Map();

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: menuId,
      title: "다음 한 장에서 소품으로 쓰기",
      contexts: ["selection"],
      documentUrlPatterns: ["https://zeta-ai.io/*"],
    });
  });
});

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// 패널이 뜨기 전에 메시지가 도착해도 한 번만 건넨다. 선택 원문은 디스크에 쓰지 않는다.
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (
    info.menuItemId !== menuId ||
    !info.pageUrl?.startsWith("https://zeta-ai.io/") ||
    !Number.isInteger(tab?.windowId) ||
    tab.windowId < 0
  )
    return;
  const windowId = tab.windowId;
  const entry = {
    prop: cleanProp(info.selectionText),
    expires: Date.now() + 10000,
  };
  waiting.set(windowId, entry);
  const discard = () => {
    if (waiting.get(windowId) === entry) waiting.delete(windowId);
  };
  setTimeout(discard, 10000);
  // 호출 전에 await를 두지 않아 우클릭 사용자 동작 안에서 패널을 연다.
  chrome.sidePanel.open({ windowId }).then(() => {
    // 이미 열린 패널은 알림으로, 새로 열리는 패널은 초기 로드에서 요청한다.
    return chrome.runtime
      .sendMessage({ type: "pick-ready", windowId })
      .catch(() => {});
  }, discard);
});

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (
    sender.url !== chrome.runtime.getURL("panel.html") ||
    request?.type !== "take-pick"
  )
    return;
  const entry = waiting.get(request.windowId);
  waiting.delete(request.windowId);
  respond(entry && entry.expires > Date.now() ? { prop: entry.prop } : null);
});
