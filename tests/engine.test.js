import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { cards } from "../extension/cards.js";
import {
  cleanProp,
  compose,
  createDeck,
  createNotebook,
  modes,
  propLimit,
} from "../extension/engine.js";

test("짧은 소품은 한글과 공백을 정리하고, 긴 문장과 지문 구분자는 거른다", () => {
  const limit = "가".repeat(propLimit);
  assert.equal(cleanProp(limit), limit);
  assert.equal(cleanProp("  낡은   열쇠 ".normalize("NFD")), "낡은 열쇠");
  for (const input of [
    null,
    123,
    " ",
    limit + "나",
    "나\n무",
    "나\u200b무",
    "*지문*",
  ]) {
    assert.equal(cleanProp(input), null);
  }
});

test("모든 카드의 그림과 세 가지 초안이 있고, 소품은 지문 한 곳에서만 바뀐다", () => {
  assert.deepEqual(modes, ["line", "act", "question"]);
  for (const card of cards) {
    const url = new URL(
      "../extension/art/" + card.id + ".webp",
      import.meta.url,
    );
    assert.ok(existsSync(url), card.id);
    assert.equal(cleanProp(card.prop), card.prop);
    assert.equal(card.act.split("{소품}").length, 2);
    assert.ok(card.line && card.question.endsWith("?"));
    const act = compose(card, "", "act");
    assert.equal(act, "*" + card.act.replace("{소품}", card.prop) + "*");
    assert.equal(compose(card, "*", "line"), act + "\n" + card.line);
    const custom = compose(card, "  금빛 $&  ", "question");
    assert.equal(
      custom,
      act.replace(card.prop, () => "금빛 $&") + "\n" + card.question,
    );
  }
  assert.throws(() => compose(cards[0], "", "unknown"), RangeError);
});

test("시연용 첫 손을 유지하고, 매 바퀴 전체를 한 번씩 쓰며 직전 세 장은 재등장하지 않는다", () => {
  const original = structuredClone(cards);
  for (const pool of [cards.slice(0, 6), cards]) {
    const deck = createDeck(pool, () => 0.4);
    assert.deepEqual(
      deck.hand.map((card) => card.name),
      ["달", "별", "바보"],
    );
    for (let cycle = 0; cycle < 3; cycle++) {
      const dealt = [];
      while (dealt.length < pool.length) {
        const previous = deck.hand;
        assert.equal(previous.length, 3);
        dealt.push(...previous);
        const next = deck.next();
        assert.deepEqual(deck.hand, next);
        assert.ok(!next.some((card) => previous.includes(card)));
      }
      assert.deepEqual(new Set(dealt), new Set(pool));
    }
  }
  assert.deepEqual(cards, original);
});

test("작거나 세 장씩 나눌 수 없거나 ID가 겹치는 덱은 거부한다", () => {
  for (const pool of [
    cards.slice(0, 3),
    cards.slice(1),
    [...cards.slice(0, 5), { ...cards[0] }],
  ]) {
    assert.throws(() => createDeck(pool), RangeError);
  }
});

test("카드나 표현을 바꿔도 직접 쓴 초안이 남고, 복원하면 최신 소품이 반영된다", () => {
  const book = createNotebook();
  const [moon, star] = cards;
  const text = "어제랑 다른 길로 가 볼까?";
  book.edit(moon, "", "line", text);
  book.edit(moon, "", "question", "");
  assert.equal(book.read(moon, "열쇠", "line"), text);
  assert.equal(book.read(moon, "", "question"), "");
  assert.equal(book.isEdited(star, "line"), false);
  assert.equal(createNotebook().isEdited(moon, "line"), false);

  book.restore(moon, "line");
  assert.equal(book.read(moon, "열쇠", "line"), compose(moon, "열쇠", "line"));
  assert.equal(book.isEdited(moon, "question"), true);
  book.edit(moon, "", "question", compose(moon, "", "question"));
  assert.equal(book.isEdited(moon, "question"), false);

  book.edit(star, "", "act", text);
  book.clear();
  assert.equal(book.isEdited(star, "act"), false);
});
