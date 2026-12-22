import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { useApp, flushStorage } from "./app";
import { act } from "../core/game";
it("刷新后恢复牌局及撤销恢复快照", async () => {
  const store = useApp.getState();
  store.createGame({
    players: [
      { id: 0, name: "Hero", stack: 100 },
      { id: 1, name: "P2", stack: 100 },
    ],
    heroId: 0,
    button: 0,
    sb: 5,
    bb: 10,
    ante: 0,
  });
  store.change((g) => act(g, 0, "Call"));
  const saved = useApp.getState().current;
  await flushStorage();
  useApp.setState({ current: null, past: [], future: [] });
  await store.load();
  expect(useApp.getState().current).toEqual(saved);
  store.undo();
  expect(useApp.getState().current?.actor).toBe(0);
  store.redo();
  expect(useApp.getState().current?.actor).toBe(1);
  await flushStorage();
});

it("完成牌局后归档，验证导入及重复记录合并", async () => {
  const store = useApp.getState();
  store.createGame({
    players: [
      { id: 0, name: "Hero", stack: 100 },
      { id: 1, name: "P2", stack: 100 },
    ],
    heroId: 0,
    button: 0,
    sb: 5,
    bb: 10,
    ante: 0,
  });
  store.change((g) => act(g, 0, "Fold"));
  const history = useApp.getState().history;
  expect(history[0].game.stage).toBe("Hand Complete");
  expect(history[0].frames.length).toBe(2);
  const { parseHistory } = await import("./app");
  const imported = parseHistory(
    JSON.parse(JSON.stringify({ version: 1, history })),
  );
  expect(() =>
    parseHistory({ version: 1, history: [{ game: {}, frames: [] }] }),
  ).toThrow();
  store.clearHistory();
  expect(useApp.getState().history).toHaveLength(0);
  store.importHistory(imported);
  store.importHistory(imported);
  expect(useApp.getState().history).toHaveLength(history.length);
  await flushStorage();
  useApp.setState({ current: null, history: [] });
  await store.load();
  expect(useApp.getState().history).toEqual(history);
});
