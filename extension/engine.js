// 한 장면의 문장만 만든다. 캐릭터의 다음 반응은 비워 둔다.
export const propLimit = 16;
export const modes = ["line", "act", "question"];

export function cleanProp(raw) {
  if (typeof raw !== "string") return null;
  const value = raw.normalize("NFC").trim();
  if (
    !value ||
    value.length > propLimit ||
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}*]/u.test(value)
  )
    return null;
  return value.replace(/\s+/gu, " ");
}

export function compose(card, prop, mode) {
  if (!modes.includes(mode)) throw new RangeError("표현 방식을 확인해 주세요.");
  const item = cleanProp(prop) || card.prop;
  // replace의 치환 문법($&, $') 때문에 사용자 소품은 함수로 넣는다.
  const gesture = card.act.replace("{소품}", () => item);
  return "*" + gesture + "*" + (mode === "act" ? "" : "\n" + card[mode]);
}

// 첫 세 장은 다시 시연하기 쉽도록 고정한다. 이후 한 바퀴 안에서 중복 없이 세 장씩 뽑는다.
export function createDeck(cards, random = Math.random) {
  if (
    cards.length < 6 ||
    cards.length % 3 !== 0 ||
    new Set(cards.map((c) => c.id)).size !== cards.length
  ) {
    throw new RangeError("서로 다른 카드가 세 장씩 두 묶음 이상 필요해요.");
  }
  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  let remaining = shuffle(cards.slice(3));
  let hand = cards.slice(0, 3);
  return {
    get hand() {
      return hand;
    },
    next() {
      if (!remaining.length) {
        // 다음 바퀴의 첫 손에는 직전 세 장이 다시 나오지 않게 한다.
        remaining = shuffle(cards.filter((c) => !hand.includes(c)));
        const first = remaining.splice(0, 3);
        remaining = shuffle(remaining.concat(hand));
        hand = first;
      } else {
        hand = remaining.splice(0, 3);
      }
      return hand;
    },
  };
}

// 직접 고친 문장은 카드와 표현 방식별로 분리한다. 패널을 닫으면 사라진다.
export function createNotebook() {
  const edits = new Map();
  const key = (card, mode) => card.id + "/" + mode;
  return {
    read(card, prop, mode) {
      return edits.get(key(card, mode)) ?? compose(card, prop, mode);
    },
    edit(card, prop, mode, text) {
      if (text === compose(card, prop, mode)) edits.delete(key(card, mode));
      else edits.set(key(card, mode), text);
    },
    isEdited(card, mode) {
      return edits.has(key(card, mode));
    },
    restore(card, mode) {
      edits.delete(key(card, mode));
    },
    clear() {
      edits.clear();
    },
  };
}
