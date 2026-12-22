import { describe, it, expect } from "vitest";
import {
  act,
  startGame,
  setBoard,
  setHole,
  settle,
  nextHand,
  legalActions,
  potTotal,
  heroMetrics,
  type GameConfig,
} from "./game";
import { calculatePots } from "./pots";
import { parseCard } from "./cards";
const config = (stacks: number[]): GameConfig => ({
  players: stacks.map((stack, id) => ({ id, name: "P" + id, stack })),
  heroId: 0,
  sb: 5,
  bb: 10,
  ante: 0,
  button: 0,
});
const cards = (s: string) => s.split(" ").map(parseCard);
describe("下注与状态", () => {
  it("Heads-up BTN 小盲先行动，翻牌后 BB 先行动", () => {
    let g = startGame(config([100, 100]));
    expect(g.players.map((p) => p.position)).toEqual(["BTN/SB", "BB"]);
    expect(g.actor).toBe(0);
    expect(potTotal(g)).toBe(15);
    expect(() => act(g, 1, "Check")).toThrow();
    g = act(g, 0, "Call");
    expect(g.actor).toBe(1);
    g = act(g, 1, "Check");
    expect(g.stage).toBe("Flop");
    expect(g.awaiting).toBe(true);
    g = setBoard(g, [...cards("As Kh 3d"), null, null]);
    expect(g.actor).toBe(1);
  });
  it("多人盲注顺序及加注至最小金额", () => {
    let g = startGame(config([200, 200, 200, 200]));
    expect(g.actor).toBe(3);
    expect(() => act(g, 3, "Raise", 19)).toThrow();
    g = act(g, 3, "Raise", 25);
    expect(g.actor).toBe(0);
    expect(legalActions(g)?.minTo).toBe(40);
    expect(() => act(g, 0, "Check")).toThrow();
    g = act(g, 0, "Call");
    expect(g.players[0].stack).toBe(175);
  });
  it("短筹码全下不重新开放已行动玩家的加注权", () => {
    let g = startGame(config([100, 100, 100, 35, 100]));
    g = act(g, 3, "Raise", 30); // seat 3 cannot raise 30 then act again; seat 4 calls
    g = act(g, 4, "Call");
    g = act(g, 0, "Call");
    g = act(g, 1, "Call");
    g = act(g, 2, "Call");
    expect(g.stage).toBe("Flop");
    let short = startGame(config([35, 100, 100, 100, 100]));
    short = act(short, 3, "Raise", 30);
    short = act(short, 4, "Call");
    short = act(short, 0, "All-in");
    short = act(short, 1, "Call");
    short = act(short, 2, "Call");
    expect(short.actor).toBe(3);
    expect(legalActions(short)?.canRaise).toBe(false);
    expect(() => act(short, 3, "Raise", 55)).toThrow();
  });
  it("累计多个 short all-in 达到整次加注后重开", () => {
    let g = startGame(config([40, 100, 100, 100, 35, 50]));
    g = act(g, 3, "Raise", 30);
    g = act(g, 4, "All-in");
    g = act(g, 5, "All-in");
    g = act(g, 0, "All-in");
    g = act(g, 1, "Call");
    g = act(g, 2, "Call");
    expect(g.actor).toBe(3);
    expect(legalActions(g)?.canRaise).toBe(true);
  });
  it("退回未跟注筹码，单人获胜与庄家轮转", () => {
    let g = startGame(config([100, 100, 100]));
    g = act(g, 0, "Raise", 50);
    g = act(g, 1, "Fold");
    g = act(g, 2, "Fold");
    expect(g.stage).toBe("Hand Complete");
    expect(g.finalPot).toBe(25);
    expect(g.players.map((p) => p.stack)).toEqual([115, 95, 90]);
    const next = nextHand(g);
    expect(next.button).toBe(1);
    expect(next.number).toBe(2);
    expect(next.players.reduce((n, p) => n + p.stack + p.committed, 0)).toBe(
      300,
    );
  });
  it("多边池、全下跑牌、摊牌与守恒", () => {
    let g = startGame(config([30, 60, 100, 100]));
    g = act(g, 3, "All-in");
    g = act(g, 0, "All-in");
    g = act(g, 1, "All-in");
    g = act(g, 2, "All-in");
    expect(g.runout).toBe(true);
    expect(calculatePots(g.players).map((p) => p.amount)).toEqual([
      120, 90, 80,
    ]);
    g = setBoard(g, cards("2s 3h 4c 9d Js"));
    expect(g.stage).toBe("Showdown");
    g = setHole(g, 0, cards("As 5s"));
    g = setHole(g, 1, cards("Jc Jh"));
    g = setHole(g, 2, cards("Kd Kc"));
    g = setHole(g, 3, cards("Qd Qc"));
    g = settle(g);
    expect(g.players.map((p) => p.stack)).toEqual([120, 90, 80, 0]);
    expect(g.players.reduce((n, p) => n + p.stack, 0)).toBe(290);
  });
  it("主池和边池资格排除弃牌者，Hero 短筹码赔率", () => {
    expect(
      calculatePots([
        { id: 0, committed: 10, folded: false },
        { id: 1, committed: 30, folded: true },
        { id: 2, committed: 50, folded: false },
        { id: 3, committed: 50, folded: false },
      ]),
    ).toEqual([
      { amount: 40, eligible: [0, 2, 3] },
      { amount: 100, eligible: [2, 3] },
    ]);
    let g = startGame(config([20, 100, 100]));
    g = act(g, 0, "All-in");
    g = act(g, 1, "Raise", 50);
    g = act(g, 2, "Call");
    expect(heroMetrics(g).eligible).toBe(60);
  });
  it("筹码不足的 BB，唯一有筹码玩家只跟真实下注", () => {
    let g = startGame(config([100, 7]));
    expect(legalActions(g)?.call).toBe(2);
    expect(legalActions(g)?.canRaise).toBe(false);
    g = act(g, 0, "Call");
    expect(g.runout).toBe(true);
    expect(potTotal(g)).toBe(14);
  });
});

describe("边界规则", () => {
  it("Ante 不计入本轮跟注金额，短筹码前注全下", () => {
    let g = startGame({ ...config([3, 100, 100]), ante: 5 });
    expect(g.players[0].stack).toBe(0);
    expect(g.players[0].committed).toBe(3);
    expect(g.players[0].street).toBe(0);
    expect(g.actor).toBe(1);
    expect(legalActions(g)?.call).toBe(5);
    g = act(g, 1, "Fold");
    expect(g.runout).toBe(true);
    expect(potTotal(g)).toBe(23);
  });
  it("补齐清除的公共牌后保留正确的行动顺序", () => {
    let g = startGame(config([100, 100]));
    g = act(g, 0, "Call");
    g = act(g, 1, "Check");
    g = setBoard(g, [...cards("As Kh Qd"), null, null]);
    expect(g.actor).toBe(1);
    g = act(g, 1, "Check");
    expect(g.actor).toBe(0);
    g = setBoard(g, [parseCard("As"), null, parseCard("Qd"), null, null]);
    expect(legalActions(g)).toBeNull();
    g = setBoard(g, [...cards("As Jh Qd"), null, null]);
    expect(g.actor).toBe(0);
    expect(legalActions(g)?.check).toBe(true);
  });
  it("平分奇数筹码时，从 BTN 左边首个获胜者分配余数", () => {
    let g = startGame({ ...config([100, 100, 100]), ante: 1 });
    g = act(g, 0, "Call");
    g = act(g, 1, "Fold");
    g = act(g, 2, "Check");
    g = setBoard(g, [...cards("As Ks Qs"), null, null]);
    g = act(g, 2, "Check");
    g = act(g, 0, "Check");
    g = setBoard(g, [...cards("As Ks Qs Js"), null]);
    g = act(g, 2, "Check");
    g = act(g, 0, "Check");
    g = setBoard(g, cards("As Ks Qs Js Ts"));
    g = act(g, 2, "Check");
    g = act(g, 0, "Check");
    g = setHole(g, 0, cards("2h 3h"));
    g = setHole(g, 2, cards("2d 3d"));
    g = settle(g);
    // Contributions: BTN 11, SB 6, BB 11 = 28, so force odd amount using a different folded contribution below.
    expect(g.players.reduce((sum, p) => sum + p.stack, 0)).toBe(300);
    expect(g.awards[0].winners).toEqual([0, 2]);
    let odd = startGame(config([100, 100, 100]));
    odd = act(odd, 0, "Call");
    odd = act(odd, 1, "Fold");
    odd = act(odd, 2, "Check");
    odd = setBoard(odd, [...cards("As Ks Qs"), null, null]);
    odd = act(odd, 2, "Check");
    odd = act(odd, 0, "Check");
    odd = setBoard(odd, [...cards("As Ks Qs Js"), null]);
    odd = act(odd, 2, "Check");
    odd = act(odd, 0, "Check");
    odd = setBoard(odd, cards("As Ks Qs Js Ts"));
    odd = act(odd, 2, "Check");
    odd = act(odd, 0, "Check");
    odd = settle(odd, [[0, 2]]);
    expect(odd.finalPot).toBe(25);
    expect(odd.players.map((p) => p.stack)).toEqual([102, 95, 103]);
  });
});
