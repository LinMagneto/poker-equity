import { it, expect } from "vitest";
import {
  startGame,
  setHole,
  act,
  setBoard,
  legalActions,
  type Game,
} from "./game";
import { parseCard } from "./cards";
import { advise, choices, prepare, readsFor, texture } from "./advisor";
import { earlier, learn, shift, response, type Context } from "./behavior";
import { review } from "./review";
import { decisions } from "./profiles";

const cards = (x: string) => x.split(" ").map(parseCard);
function start(stacks: number[], hero = 0, hole = "Ad 8c") {
  const g = startGame({
    button: 0,
    heroId: hero,
    sb: 5,
    bb: 10,
    ante: 0,
    players: stacks.map((stack, id) => ({
      id,
      name: "P" + id,
      profileId: "p" + id,
      stack,
    })),
  });
  return setHole(g, hero, cards(hole));
}
function river() {
  let g = act(act(start([180, 180], 1), 0, "Raise", 30), 1, "Call");
  g = setBoard(g, [...cards("Qs 8h 3c"), null, null]);
  g = act(act(act(g, 1, "Check"), 0, "Bet", 30), 1, "Call");
  g = setBoard(g, [...cards("Qs 8h 3c 2d"), null]);
  g = act(act(g, 1, "Check"), 0, "Check");
  g = setBoard(g, cards("Qs 8h 3c 2d 9d"));
  return act(act(g, 1, "Check"), 0, "All-in");
}
it("轮到 Hero 且手牌齐全才评估，所有候选操作合法，快照不变", () => {
  const g = start([100, 100]);
  const copy = structuredClone(g);
  const r = advise(prepare(g, [], []));
  expect(g).toEqual(copy);
  expect(r.ranked.map((x) => x.action)).toEqual(
    expect.arrayContaining(["Call", "Raise", "All-in", "Fold"]),
  );
  for (const row of r.ranked)
    expect(() => act(g, 0, row.action, row.to)).not.toThrow();
  expect(choices(act(g, 0, "Call"))).toEqual([]);
  expect(() => advise(prepare(setHole(g, 0, [null, null]), [], []))).toThrow();
  const bb = act(start([100, 100], 1), 0, "Call");
  expect(choices(bb).map((x) => x.action)).toContain("Check");
  expect(choices(bb).map((x) => x.action)).not.toContain("Fold");
});
it("短码不足额全下不会建议非法再加注", () => {
  let g = start([35, 100, 100, 100, 100], 3);
  g = act(g, 3, "Raise", 30);
  g = act(act(g, 4, "Call"), 0, "All-in");
  g = act(act(g, 1, "Call"), 2, "Call");
  expect(legalActions(g)?.canRaise).toBe(false);
  expect(choices(g).map((c) => c.action)).toEqual(["Fold", "Call"]);
});
it("河牌面对全下按给定范围枚举，跟注 EV 使用新增成本", () => {
  const r = advise(prepare(river(), [], []));
  expect(r.samples).toBe(990);
  expect(r.exact).toBe(true);
  expect(r.share).toBeCloseTo(0.2662, 3);
  expect(r.ranked[0]).toMatchObject({ action: "Fold", ev: 0 });
  expect(r.ranked[1].ev).toBeCloseTo(360 * r.share - 120, 8);
  expect(r.ranked[1].raise).toBe(0);
});
it("分池分别摊牌，退还未跟注额，已全下者不能诈走", () => {
  let g = start([30, 100, 60], 2, "Ks Kd");
  g = setHole(setHole(g, 0, cards("As Ah")), 1, cards("Qs Qd"));
  g = act(act(g, 0, "All-in"), 1, "All-in");
  const r = advise(prepare(g, [], []));
  expect(r.metrics.eligiblePots.map((p) => p.amount)).toEqual([90, 60]);
  expect(r.ranked.find((c) => c.action === "All-in")!.ev).toBeCloseTo(
    150 * r.share - 50,
    6,
  );
  const h = act(start([30, 100, 100], 1), 0, "All-in");
  const multi = advise(prepare(h, [], []));
  for (const c of multi.ranked) {
    expect(c.fold).toBe(0);
    expect(c.responses[0].observed).toBe(false);
  }
});
it("固定随机样本可重现，爱抓诈唬与容易弃牌产生不同回应", () => {
  const g = start([100, 100]);
  const calc = (trait: "爱抓诈唬" | "容易弃牌") =>
    advise(
      prepare(g, [], readsFor(g, [{ id: "p1", name: "p", note: "", trait }])),
    );
  const a = calc("爱抓诈唬"),
    b = calc("容易弃牌");
  expect(calc("爱抓诈唬")).toEqual(a);
  const at = (r: typeof a) => r.ranked.find((c) => c.to === 20)!.fold;
  expect(at(b)).toBeGreaterThan(at(a));
  expect(texture(cards("As 8d"), cards("2s 3s 4s")).blocker).toBe("A♠");
  expect(texture(cards("5c 6c"), cards("7s 8s 2h")).draw).toBeGreaterThan(0);
});
it("复盘按行动前快照计算，比较任意自定义金额，不读取未来的牌或历史", () => {
  const g = start([100, 100]),
    next = act(g, 0, "Raise", 47);
  const reads = readsFor(g, [
    { id: "p1", name: "p", note: "", trait: "爱抓诈唬" },
  ]);
  decisions(next)[0].reads = reads;
  const game = setHole(act(next, 1, "Fold"), 1, cards("Kc Kh"));
  const future = {
    ...game,
    id: "future",
    started: g.started + 100,
    ended: g.started + 200,
  };
  const history = [{ game }, { game: future }];
  expect(earlier(history, g)).toHaveLength(0);
  const report = review({ game, frames: [g, next, game] }, history);
  const live = advise(prepare(g, [], reads));
  expect(report.rows[0].advice.ranked).toEqual(live.ranked);
  expect(report.rows[0].advice.actual?.to).toBe(47);
  expect(report.gap).toBeCloseTo(
    live.ranked[0].ev - report.rows[0].advice.actual!.ev,
  );
  const hidden = setHole(g, 0, [null, null]);
  const withoutCards = act(hidden, 0, "Raise", 47);
  expect(
    review(
      { game, frames: [hidden, withoutCards, act(withoutCards, 1, "Fold")] },
      history,
    ).skipped,
  ).toBe(1);
});
it("按机会分母和时间顺序回测，最近 20 局反馈校准，新历史不回填到旧预测", () => {
  const history: { game: Game }[] = [];
  for (let i = 0; i < 50; i++) {
    let g = act(start([100, 100, 100]), 0, "All-in");
    g = act(g, 1, i < 30 ? "Call" : "Fold");
    g = act(g, 2, "Fold");
    history.push({
      game: { ...g, stage: "Hand Complete", started: i, ended: i + 1 },
    });
  }
  const early = learn(history.slice(0, 30)).get("p1")!;
  const b = learn(history.reverse()).get("p1")!;
  expect(b.total).toEqual({ n: 50, fold: 20, raise: 0 });
  expect(b.by.get("面对全下")?.n).toBe(50);
  expect(b.prediction.n).toBe(50);
  expect(shift(b)).toBe(1);
  const c: Context = {
    street: "Preflop",
    price: 2,
    position: "SB",
    raised: false,
    checked: false,
    canRaise: false,
    jam: true,
  };
  expect(response(c, b).fold).toBeGreaterThan(response(c, early).fold);
  expect(response(c, b).raise).toBe(0);
});
it("十人桌行动概率、收益有限，深筹码全下会收窄跟注范围", () => {
  const r = advise(prepare(start(Array(10).fill(1000), 3, "7s 2h"), [], []));
  expect(r.ranked[0].action).toBe("Fold");
  for (const c of r.ranked) {
    expect(Number.isFinite(c.ev)).toBe(true);
    for (const a of c.responses)
      if (a.observed) expect(a.call + a.raise + a.fold).toBeCloseTo(1);
  }
});
it("公共牌为皇家同花顺时，任何下注都不能骗走必平的对手", () => {
  let g = act(act(start([100, 100]), 0, "Call"), 1, "Check");
  const board = cards("As Ks Qs Js Ts");
  for (const n of [3, 4, 5]) {
    g = setBoard(g, [...board.slice(0, n), ...Array(5 - n).fill(null)]);
    g = act(g, 1, "Check");
    if (n < 5) g = act(g, 0, "Check");
  }
  const r = advise(prepare(g, [], []));
  expect(r.ranked[0].action).toBe("Check");
  for (const c of r.ranked) {
    expect(c.fold).toBe(0);
    expect(c.ev).toBeCloseTo(10);
  }
});
it("面对下注才统计过牌反加注机会，分街和下注尺度的分母一致", () => {
  let g = act(act(start([100, 100]), 0, "Call"), 1, "Check");
  g = setBoard(g, [...cards("As Ks Qs"), null, null]);
  g = act(act(act(g, 1, "Check"), 0, "Bet", 10), 1, "Raise", 30);
  g = act(g, 0, "Fold");
  const all = learn([{ game: g }]);
  expect(all.get("p0")!.by.get("面对加注")).toEqual({
    n: 1,
    fold: 1,
    raise: 0,
  });
  expect(all.get("p1")!.by.get("过牌后可加注")).toEqual({
    n: 1,
    fold: 0,
    raise: 1,
  });
  expect(all.get("p1")!.by.get("Flop中注")?.n).toBe(1);
});
