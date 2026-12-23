import { expect, it } from "vitest";
import {
  act,
  bindProfile,
  startGame,
  setHole,
  setBoard,
  settle,
  nextHand,
} from "./game";
import { collectStats, decisions, emptyStats } from "./profiles";
import { parseCard, DECK } from "./cards";
import { distribution, modelFor } from "./ranges";
import { calculateEquity } from "./equity";

const cards = (s: string) => s.split(" ").map(parseCard);
function start() {
  return startGame({
    button: 0,
    heroId: 0,
    sb: 5,
    bb: 10,
    ante: 0,
    players: [0, 1, 2].map((id) => ({
      id,
      name: "P" + id,
      stack: 1000,
      profileId: "id" + id,
    })),
  });
}
function observed() {
  let g = act(start(), 0, "Fold");
  g = act(g, 1, "Raise", 30);
  g = act(g, 2, "Raise", 90);
  g = act(g, 1, "Call");
  g = setBoard(g, [...cards("Qs 8h 3c"), null, null]);
  g = act(g, 1, "Check");
  g = act(g, 2, "Bet", 120);
  g = act(g, 1, "Call");
  g = setBoard(g, [...cards("Qs 8h 3c 2d"), null]);
  g = act(g, 1, "Check");
  g = act(g, 2, "Check");
  g = setBoard(g, cards("Qs 8h 3c 2d 9d"));
  g = act(g, 1, "Bet", 130);
  g = act(g, 2, "Call");
  return g;
}
it("旁观结算归档未亮牌、部分底牌、机会分母与赢家净额", () => {
  const g = observed();
  expect(collectStats([{ game: g }]).size).toBe(0);
  const game = settle(
    setHole(setHole(g, 1, cards("Ad Kc")), 2, [parseCard("Qh"), null]),
    [[2]],
  );
  const stats = collectStats([{ game }]);
  expect(stats.get("id0")).toMatchObject({ vpip: 0, pre: 1, post: 0 });
  expect(stats.get("id1")).toMatchObject({
    pre: 1,
    vpip: 1,
    pfr: 1,
    threeChances: 0,
    shown: 1,
    riverShown: 1,
    riverHigh: 1,
    net: -340,
  });
  expect(stats.get("id2")).toMatchObject({
    won: 1,
    net: 340,
    three: 1,
    threeChances: 1,
    cbet: 1,
    cbetChances: 1,
    shown: 0,
    riverShown: 0,
    unshown: 1,
  });
  expect(collectStats([{ game }], game.id).size).toBe(0);
  expect(nextHand(game).players[2].profileId).toBe("id2");
  const hidden = collectStats([{ game: settle(g, [[1]]) }]).get("id1");
  expect(hidden).toMatchObject({
    won: 1,
    shown: 0,
    unshown: 1,
    riverShown: 0,
    net: 340,
  });
});
it("绑定按身份区分，重复占座受阻，弃牌获池后可补录", () => {
  expect(() => bindProfile(start(), 1, { id: "id2", name: "B" })).toThrow();
  const g = bindProfile(start(), 1, { id: "other", name: "A" });
  const game = setHole(act(act(g, 0, "Fold"), 1, "Fold"), 2, cards("As Kh"));
  expect(collectStats([{ game }]).get("id2")).toMatchObject({
    shown: 1,
    pre: 0,
    won: 1,
    showdowns: 0,
  });
  expect(nextHand(game).players[1].profileId).toBe("other");
});
const hero = cards("Qd Jh"),
  board = cards("Qs 8h 3c 2d");
const input = { hero, board, opponents: [[]], dead: [], iterations: 1000 };
it("均匀时与原引擎一致，位置、加注、下注额和个人历史改变范围", () => {
  const g = start(),
    p = g.players[1],
    m = modelFor(g, p);
  const run = (model: typeof m) =>
    calculateEquity({ ...input, models: [model] });
  const r = run(m);
  expect(r.samples).toBe(45540);
  expect(r.equity).toBeCloseTo(calculateEquity(input).equity, 10);
  const opened = act(act(g, 0, "Fold"), 1, "Raise", 30);
  const a = modelFor(opened, p);
  const u = run({ ...a, position: "UTG" }),
    b = run({ ...a, position: "BTN" });
  expect(u.equity).toBeLessThan(b.equity);
  const tight = run({ ...a, stats: { ...emptyStats(), pre: 100, pfr: 4 } });
  expect(tight.equity).toBeLessThan(run(a).equity);
  const observedModel = modelFor(observed(), g.players[2]);
  observedModel.actions = observedModel.actions.filter(
    (a) => a.street !== "River",
  );
  const large = run(observedModel);
  const bet = observedModel.actions.find((a) => a.action === "Bet")!;
  bet.to = bet.amount = 20;
  expect(large.equity).toBeLessThan(run(observedModel).equity);
  expect(large.grids![0].reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9);
  expect(large.subsetEquities![1]).toBeCloseTo(large.equity, 9);
});
it("多人有权抽牌无重复，排除死牌并保留边池平分", () => {
  const g = observed(),
    m = modelFor(g, g.players[1]);
  const deck = DECK.filter((c) => ![...board, ...hero].includes(c));
  const sample = distribution(deck, [], m, board);
  let seed = 123;
  const rng = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let k = 0; k < 100; k++) {
    const used: number[] = [];
    for (let i = 0; i < 9; i++) {
      const { cards, factor } = sample(used, rng);
      expect(factor).toBeGreaterThan(0);
      used.push(...cards);
    }
    expect(new Set(used).size).toBe(18);
  }
  const r = calculateEquity(
    {
      ...input,
      hero: cards("2c 3d"),
      board: cards("As Ks Qs Js Ts"),
      opponents: [[], [], cards("4h")],
      dead: cards("6h"),
      models: [m, m, m],
    },
    rng,
  );
  expect(r.exact).toBe(false);
  expect(r.tie).toBe(1);
  expect(r.equity).toBeCloseTo(0.25, 10);
  expect(r.subsetEquities![3]).toBeCloseTo(1 / 3, 10);
  expect(decisions(g)[2]).toMatchObject({
    facing: 30,
    owed: 20,
    to: 90,
    pot: 40,
  });
});
