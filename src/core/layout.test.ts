import { expect, it } from "vitest";
import {
  act,
  correctStack,
  getPlayer,
  nextHand,
  notePlayer,
  potTotal,
  setBoard,
  setDead,
  setHole,
  startGame,
} from "./game";
import {
  changeLayout,
  isSmallBlind,
  requiresRestart,
  type LayoutChange,
} from "./layout";
import { decisions } from "./profiles";
const start = (stacks = [100, 200, 300, 400, 500], ante = 0) =>
  startGame(
    {
      players: stacks.map((stack, id) => ({
        id,
        name: "P" + id,
        profileId: "id" + id,
        stack,
      })),
      heroId: 0,
      button: 0,
      sb: 5,
      bb: 10,
      ante,
    },
    7,
  );
const swap = (from: number, to: number): LayoutChange => ({
  type: "swap",
  from,
  to,
});
const blind = (seat: number): LayoutChange => ({ type: "smallBlind", seat });
it("交换 Hero 和小盲时手牌、筹码、笔记和身份随玩家，座位与朝向不动", () => {
  const g = setDead(
    notePlayer(setHole(start(undefined, 2), 0, [2, 5]), 0, "笔记"),
    [9],
  );
  const next = changeLayout(g, swap(0, 1));
  expect(next).toMatchObject({
    id: g.id,
    number: 7,
    started: g.started,
    actor: 3,
    button: 0,
    dead: [9],
  });
  expect(next.config).toMatchObject({ heroId: 1, bottomSeat: 0 });
  expect(next.players[1]).toMatchObject({
    name: "P0",
    profileId: "id0",
    handNote: "笔记",
    position: "SB",
    stack: 93,
    initial: 100,
    committed: 7,
    street: 5,
    hole: [2, 5],
  });
  expect(next.players[0]).toMatchObject({
    name: "P1",
    profileId: "id1",
    position: "BTN",
    stack: 198,
    committed: 2,
  });
  expect(next.config.players[1]).toMatchObject({
    id: 1,
    profileId: "id0",
    stack: 100,
  });
  expect(g.players[0].name).toBe("P0");
  expect(changeLayout(next, swap(0, 1)).players).toEqual(g.players);
});
it("反复改小盲只重算一次强制投入，跳过空位并使用修正后的起始筹码", () => {
  let g = correctStack(start([100, 200, 0, 6, 500], 2), 1, 95);
  const sum = g.players.reduce((s, p) => s + p.initial, 0);
  for (const id of [3, 4, 0, 1, 3]) {
    g = changeLayout(g, blind(id));
    expect(g.players.filter(isSmallBlind).map((p) => p.id)).toEqual([id]);
    expect(g.players.reduce((s, p) => s + p.stack, 0) + potTotal(g)).toBe(sum);
    expect(g.players.every((p) => p.initial === p.stack + p.committed)).toBe(
      true,
    );
  }
  expect(g.button).toBe(1);
  expect(g.config.button).toBe(1);
  expect(g.players[3]).toMatchObject({ street: 4, stack: 0, status: "All-in" });
  expect(g.players[4]).toMatchObject({ position: "BB", street: 10 });
  expect(g.actor).toBe(0);
  expect(g.players[1].initial).toBe(102);
  expect(() => changeLayout(g, blind(2))).toThrow();
  expect(changeLayout(g, blind(3))).toBe(g);
});
it("双人小盲兼庄，翻前先行动，翻后大盲先行动，下一局轮转保留座位", () => {
  let g = changeLayout(changeLayout(start([100, 200]), swap(0, 1)), blind(1));
  expect(g.players[1].position).toBe("BTN/SB");
  expect(g.actor).toBe(1);
  expect(
    setBoard(act(act(g, 1, "Call"), 0, "Check"), [1, 2, 3, null, null]).actor,
  ).toBe(0);
  g = act(g, 1, "Fold");
  expect(() => changeLayout(g, swap(1, 0))).toThrow();
  const next = nextHand(g);
  expect(next.config).toMatchObject({ heroId: 1, button: 0, bottomSeat: 0 });
  expect(next.players[1].name).toBe("P0");
  expect(next.actor).toBe(0);
});
it("前面有人加注后，未行动的非盲位仍可互换并保留原记录", () => {
  const initial = notePlayer(start(undefined, 1), 0, "观察");
  delete initial.players[4].profileId;
  const g = act(initial, 3, "Raise", 40);
  const next = changeLayout(g, swap(4, 0));
  expect(next.actor).toBe(4);
  expect(next.config.heroId).toBe(4);
  expect(getPlayer(next, 4)).toMatchObject({
    position: "CO",
    name: "P0",
    stack: 99,
  });
  expect(next.players[0].handNote).toBeUndefined();
  expect(next.players[0].profileId).toBeUndefined();
  expect(next.players[4].handNote).toBe("观察");
  expect(next.players[4].profileId).toBe("id0");
  expect(next.currentBet).toBe(40);
  expect(potTotal(next)).toBe(potTotal(g));
  expect(decisions(next)).toEqual(decisions(g));
  expect(requiresRestart(g, swap(3, 4))).toBe(true);
  expect(requiresRestart(g, swap(0, 1))).toBe(true);
});
it("行动后重排需要确认，清除旧行动和公共牌，保留底牌且不重复扣盲", () => {
  let g = setHole(start([100, 200]), 0, [5, 6]);
  g = setBoard(act(act(g, 0, "Call"), 1, "Check"), [1, 2, 3, null, null]);
  for (const edit of [swap(0, 1), blind(1)]) {
    expect(() => changeLayout(g, edit)).toThrow("确认");
    const next = changeLayout(g, edit, true);
    expect(next.stage).toBe("Preflop");
    expect(next.board.every((c) => c === null)).toBe(true);
    expect(getPlayer(next, next.config.heroId).hole).toEqual([5, 6]);
    expect(potTotal(next)).toBe(15);
    expect(decisions(next)).toEqual([]);
    expect(decisions(g)).toHaveLength(2);
  }
});
