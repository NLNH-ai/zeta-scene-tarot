import { cards } from "./cards.js";
import { cleanProp, createDeck, createNotebook } from "./engine.js";

const byId = (id) => document.getElementById(id);
let deck = createDeck(cards);
const notebook = createNotebook();
let current = null;
let mode = "line";
const prop = byId("prop");
const draft = byId("draft");
const guide = document.querySelector("dialog");
const status = byId("status");

function renderHand() {
  byId("hand").replaceChildren(
    ...deck.hand.map((card) => {
      const button = byId("card").content.firstElementChild.cloneNode(true);
      button.dataset.card = card.id;
      const image = button.querySelector("img");
      image.addEventListener("error", () => {
        image.hidden = true;
        button.querySelector(".illustration").textContent = card.name;
      });
      image.src = "art/" + card.id + ".webp";
      button.querySelector("strong").textContent = card.name;
      button.querySelector(".prompt").textContent = card.cue;
      button.addEventListener("click", () => show(card));
      return button;
    }),
  );
}

function renderEditState() {
  const edited = notebook.isEdited(current, mode);
  byId("restore").hidden = !edited;
  byId("editHint").textContent = edited
    ? "수정한 문장을 유지해요. 새 초안을 적용하면 수정 내용이 지워져요."
    : "내 말투에 맞게 직접 고쳐도 돼요.";
  byId("copy").disabled = !draft.value.trim() || invalid();
}

function invalid() {
  return Boolean(prop.value.trim() && !cleanProp(prop.value));
}

function refresh() {
  byId("clear").hidden = !prop.value;
  status.textContent = "";
  const warning = byId("propWarning");
  warning.hidden = !invalid();
  warning.textContent = invalid()
    ? "별표나 줄바꿈 없이 16자 이내로 써 주세요."
    : "";
  prop.setAttribute("aria-invalid", String(invalid()));
  if (!current) return;
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  draft.value = notebook.read(current, prop.value, mode);
  renderEditState();
}

function show(card) {
  const previous = current;
  current = card;
  byId("pick").hidden = Boolean(card);
  byId("reading").hidden = byId("editor").hidden = !card;
  byId("hint").hidden = Boolean(card);
  prop.placeholder = card ? "기본 소품 · " + card.prop : "예를 들어, 낡은 열쇠";
  if (card) {
    byId("cardName").textContent = card.name;
    byId("cue").textContent = card.cue;
    byId("picture").hidden = false;
    byId("picture").src = "art/" + card.id + ".webp";
    byId("picture").alt = card.name + " 카드";
    byId("cue").focus({ preventScroll: true });
  } else {
    draft.value = "";
    if (previous)
      document
        .querySelector('[data-card="' + previous.id + '"]')
        ?.focus({ preventScroll: true });
  }
  refresh();
  window.scrollTo(0, 0);
}

byId("picture").addEventListener(
  "error",
  () => (byId("picture").hidden = true),
);
byId("shuffle").addEventListener("click", () => {
  deck.next();
  renderHand();
  status.textContent =
    deck.hand.map((c) => c.name).join(", ") + " 카드를 펼쳤어요.";
});
byId("back").addEventListener("click", () => show(null));
for (const button of document.querySelectorAll("[data-mode]")) {
  button.addEventListener("click", () => {
    mode = button.dataset.mode;
    refresh();
  });
}
prop.addEventListener("input", refresh);
byId("clear").addEventListener("click", () => {
  prop.value = "";
  refresh();
  prop.focus();
});
draft.addEventListener("input", () => {
  notebook.edit(current, prop.value, mode, draft.value);
  status.textContent = "";
  renderEditState();
});
byId("restore").addEventListener("click", () => {
  notebook.restore(current, mode);
  refresh();
  draft.focus();
});
byId("copy").addEventListener("click", async () => {
  const value = draft.value;
  if (!value.trim() || invalid()) return;
  try {
    await navigator.clipboard.writeText(value);
    if (value === draft.value)
      status.textContent = "복사했어요. 제타 입력창에 붙여 넣으세요.";
  } catch {
    if (value !== draft.value) return;
    draft.focus();
    draft.select();
    status.textContent = "문장을 선택했어요. Ctrl+C 또는 ⌘C로 복사하세요.";
  }
});
byId("guide").addEventListener("click", () => guide.showModal());
byId("closeGuide").addEventListener("click", () => guide.close());
byId("reset").addEventListener("click", () => {
  notebook.clear();
  deck = createDeck(cards);
  mode = "line";
  prop.value = "";
  renderHand();
  show(null);
  byId("hand").firstElementChild.focus({ preventScroll: true });
  status.textContent = "소품과 수정한 문장을 모두 비웠어요.";
});

function receive(value) {
  const item = cleanProp(value);
  if (!item) {
    status.textContent = "소품 이름만 한 줄로 16자 이내로 선택해 주세요.";
    return;
  }
  prop.value = item;
  refresh();
  status.textContent =
    current && notebook.isEdited(current, mode)
      ? "소품을 가져왔어요. 수정한 문장에 반영하려면 새 초안을 적용하세요."
      : "소품을 가져왔어요.";
}

// 연습방은 같은 출처의 부모 프레임에서 누른 예시만 처리한다.
if (window.parent !== window) {
  byId("demo").hidden = true;
  window.addEventListener("message", (event) => {
    if (
      event.origin === location.origin &&
      event.source === window.parent &&
      event.data?.type === "demo-pick"
    )
      receive(event.data.prop);
  });
} else if (globalThis.chrome?.runtime?.id) {
  const { id: windowId } = await chrome.windows.getCurrent();
  async function takePick() {
    try {
      const entry = await chrome.runtime.sendMessage({
        type: "take-pick",
        windowId,
      });
      if (entry) receive(entry.prop);
    } catch {
      status.textContent = "소품을 직접 입력하거나 패널을 다시 열어 주세요.";
    }
  }
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "pick-ready" && message.windowId === windowId)
      void takePick();
  });
  void takePick();
}
renderHand();
