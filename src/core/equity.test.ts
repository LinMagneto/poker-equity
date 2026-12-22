import { describe, it, expect } from "vitest";
import { parseCard, validateCards } from "./cards";
import { evaluate, handName } from "./evaluator";
import { calculateEquity } from "./equity";
const cards = (str: string) => str.split(" ").map(parseCard);
describe("牌型评估", () => {
  const examples = [
    "As Kd 9c 7h 4s",
    "As Ad Kc 7h 4s",
    "As Ad Kc Kh 4s",
    "As Ad Ac 7h 4s",
    "As 2d 3c 4h 5s",
    "As Js 9s 7s 4s",
    "As Ad Ac Kh Ks",
    "As Ad Ac Ah Ks",
    "5s 6s 7s 8s 9s",
    "As Ks Qs Js Ts",
  ];
  it("所有牌型按等级比较", () => {
    const scores = examples.map((s) => evaluate(cards(s)));
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(scores.map(handName)).toEqual([
      "高牌",
      "一对",
      "两对",
      "三条",
      "顺子",
      "同花",
      "葫芦",
      "四条",
      "同花顺",
      "皇家同花顺",
    ]);
  });
  it("轮子顺子、踢脚与七张牌", () => {
    expect(evaluate(cards("As 2d 3c 4h 5s Kh Qh"))).toBeLessThan(
      evaluate(cards("2s 3d 4c 5h 6s")),
    );
    expect(evaluate(cards("As Ad Kc 7h 4s"))).toBeGreaterThan(
      evaluate(cards("As Ad Qc 7h 4s")),
    );
    expect(handName(evaluate(cards("As Ad Ac Kh Ks Kc 2h")))).toBe("葫芦");
  });
  it("禁止重复与无效牌", () => {
    expect(() => validateCards(cards("As As"))).toThrow();
    expect(() => validateCards([52])).toThrow();
  });
});
describe("权益", () => {
  it("公共牌皇家同花顺，三人均分", () => {
    const r = calculateEquity({
      hero: cards("2d 3d"),
      board: cards("As Ks Qs Js Ts"),
      opponents: [cards("2h 3h"), cards("2c 3c")],
      dead: [],
      iterations: 10,
    });
    expect(r.exact).toBe(true);
    expect(r.tie).toBe(1);
    expect(r.equity).toBeCloseTo(1 / 3);
  });
  it("确定性转牌 同花与顺子补牌对抗三条", () => {
    const r = calculateEquity({
      hero: cards("As Ks"),
      board: cards("2s 7s Qd Jh"),
      opponents: [cards("Qc Qh")],
      dead: [],
      iterations: 100,
    });
    expect(r.samples).toBe(44);
    expect(r.win).toBeCloseTo(10 / 44);
  });
  it("已知必胜河牌对随机对手精确枚举", () => {
    const r = calculateEquity({
      hero: cards("As Ks"),
      board: cards("Qs Js Ts 2d 3h"),
      opponents: [[]],
      dead: [],
      iterations: 100,
    });
    expect(r.samples).toBe(990);
    expect(r.win).toBe(1);
  });
  it("随机模拟使用合法的牌并统计完整", () => {
    let seed = 42;
    const rng = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const r = calculateEquity(
      {
        hero: cards("As Ah"),
        board: [],
        opponents: [[]],
        dead: [],
        iterations: 20000,
      },
      rng,
    );
    expect(r.exact).toBe(false);
    expect(r.equity).toBeGreaterThan(0.83);
    expect(r.equity).toBeLessThan(0.87);
    expect(r.win + r.tie + r.lose).toBeCloseTo(1);
  });
});

it("对各边池的竞争者子集分别计算底池权益", () => {
  // Hero beats one opponent and loses to another. Main pool = 0, side pool = 1.
  const r = calculateEquity({
    hero: cards("Ks Kd"),
    board: cards("2s 3h 7c 9d Js"),
    opponents: [cards("Qs Qd"), cards("As Ad")],
    dead: [],
    iterations: 20,
  });
  expect(r.equity).toBe(0);
  expect(r.subsetEquities).toEqual([1, 1, 0, 0]);
});
it("精确枚举单张已知对手手牌并排除死牌", () => {
  const r = calculateEquity({
    hero: cards("As Ks"),
    board: cards("Qs Js Ts 2d 3h"),
    opponents: [cards("Qh")],
    dead: cards("2h 4h"),
    iterations: 10,
  });
  expect(r.exact).toBe(true);
  expect(r.samples).toBe(42);
  expect(r.win).toBe(1);
});
