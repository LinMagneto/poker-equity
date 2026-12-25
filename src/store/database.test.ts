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

it("固定玩家跨局持久化、撤销、无损导入以及兼容旧数据", async () => {
  const { parseProfiles, parseHistory } = await import("./app");
  const { collectStats } = await import("../core/profiles");
  const { notePlayer } = await import("../core/game");
  const { readLocal, writeLocal } = await import("./database");
  const store = useApp.getState();
  const profile = { id: "vera", name: "小林", note: "喜欢在按钮位开池" };
  store.saveProfile(profile);
  store.createGame({
    players: [
      { id: 0, name: "Hero", stack: 100 },
      { id: 1, name: "小林", profileId: profile.id, stack: 100 },
    ],
    button: 0,
    heroId: 0,
    sb: 5,
    bb: 10,
    ante: 0,
  });
  store.change((g) => act(g, 0, "Fold"));
  const count = () =>
    collectStats(useApp.getState().history).get(profile.id)?.hands ?? 0;
  expect(count()).toBe(1);
  store.undo();
  expect(count()).toBe(0);
  store.redo();
  expect(count()).toBe(1);
  store.change((g) => notePlayer(g, 1, "未亮牌"));
  const { profiles, history } = useApp.getState();
  const data = JSON.parse(JSON.stringify({ version: 1, profiles, history }));
  store.clearHistory();
  useApp.setState({ profiles: [] });
  store.importHistory(parseHistory(data), parseProfiles(data.profiles));
  store.importHistory(parseHistory(data), parseProfiles(data.profiles));
  expect(count()).toBe(1);
  expect(useApp.getState().profiles).toEqual([profile]);
  expect(
    useApp
      .getState()
      .history.some((e) => e.game.players[1].handNote === "未亮牌"),
  ).toBe(true);
  expect(() => parseProfiles([profile, profile])).toThrow();
  const invalid = structuredClone(data);
  invalid.history[0].game.events[1].decision.pot = -1;
  expect(() => parseHistory(invalid)).toThrow();
  store.next();
  await flushStorage();
  useApp.setState({ current: null, profiles: [] });
  await store.load();
  expect(useApp.getState().profiles).toEqual([profile]);
  expect(useApp.getState().current?.players[1].profileId).toBe(profile.id);
  const saved = await readLocal<import("./app").Saved>("app");
  await writeLocal("app", {
    ...saved,
    profiles: undefined,
    current: null,
    past: [],
    history: history.filter((h) => !h.game.players.some((p) => p.profileId)),
  });
  await store.load();
  expect(useApp.getState().profiles).toEqual([]);
  expect(useApp.getState().error).toBeNull();
});

it("决策标签和全下标记可持久化、撤销、导出和校验", async () => {
  const { parseHistory, parseProfiles } = await import("./app");
  const profile = {
    id: "read",
    name: "阿飞",
    note: "",
    trait: "强牌慢打" as const,
  };
  expect(() => parseProfiles([{ ...profile, trait: "未知" }])).toThrow();
  const store = useApp.getState();
  store.saveProfile(profile);
  store.createGame({
    players: [
      { id: 0, name: "Hero", stack: 100 },
      { id: 1, name: "阿飞", stack: 100, profileId: "read" },
    ],
    heroId: 0,
    button: 0,
    sb: 5,
    bb: 10,
    ante: 0,
  });
  store.change((g) => {
    const next = act(g, 0, "All-in");
    next.events[g.events.length].decision!.reads = [
      { id: 1, trait: profile.trait },
    ];
    return next;
  });
  store.change((g) => act(g, 1, "Fold"));
  store.undo();
  store.redo();
  await flushStorage();
  const data = JSON.parse(
    JSON.stringify({ version: 1, history: useApp.getState().history }),
  );
  const d = parseHistory(data)[0].game.events.find((e) => e.decision)?.decision;
  expect(d).toMatchObject({
    jam: true,
    reads: [{ id: 1, trait: profile.trait }],
  });
  data.history[0].game.events[1].decision.reads[0].trait = "未知";
  expect(() => parseHistory(data)).toThrow();
});
