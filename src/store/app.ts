import { traits } from "../core/behavior";
import type { Profile } from "../core/profiles";
import { create } from "zustand";
import {
  type Game,
  type GameConfig,
  type Street,
  startGame,
  nextHand,
} from "../core/game";
import type { EquityResult } from "../core/equity";
import { readLocal, writeLocal } from "./database";
import { validateCards, compact } from "../core/cards";
import { equityInputForGame } from "../core/analysis";
export interface HistoryEntry {
  game: Game;
  frames: Game[];
}
export interface Saved {
  profiles: Profile[];
  version: 1;
  current: Game | null;
  past: Game[];
  future: Game[];
  history: HistoryEntry[];
  iterations: number;
  theme: "dark" | "light";
}
const initial: Saved = {
  profiles: [],
  version: 1,
  current: null,
  past: [],
  future: [],
  history: [],
  iterations: 20000,
  theme: "dark",
};
interface Store extends Saved {
  ready: boolean;
  error: string | null;
  saving: boolean;
  load: () => Promise<void>;
  createGame: (config: GameConfig) => void;
  change: (fn: (g: Game) => Game) => void;
  next: () => void;
  undo: () => void;
  redo: () => void;
  equity: (street: Street, key: string, result: EquityResult) => void;
  historyEquity: (id: string, street: Street, result: EquityResult) => void;
  setIterations: (n: number) => void;
  setTheme: (theme: Saved["theme"]) => void;
  saveProfile: (profile: Profile) => boolean;
  importHistory: (entries: HistoryEntry[], profiles?: Profile[]) => void;
  clearHistory: () => void;
  clearError: () => void;
}
const payload = (s: Store): Saved => ({
  version: 1,
  profiles: s.profiles,
  current: s.current,
  past: s.past,
  future: s.future,
  history: s.history,
  iterations: s.iterations,
  theme: s.theme,
});
let queue = Promise.resolve();
let pendingWrites = 0;
let lastWriteError: unknown = null;
let restoring: Promise<void> | null = null;
function persist() {
  const snapshot = payload(useApp.getState());
  pendingWrites++;
  useApp.setState({ saving: true });
  queue = queue
    .catch(() => {})
    .then(() => writeLocal("app", snapshot))
    .then(() => {
      lastWriteError = null;
    })
    .catch((e) => {
      lastWriteError = e;
      useApp.setState({ error: "本地保存失败：" + String(e) });
    })
    .finally(() => {
      pendingWrites--;
      useApp.setState({ saving: pendingWrites > 0 });
    });
}
export async function flushStorage() {
  await queue;
  if (lastWriteError) throw lastWriteError;
}
function archive(history: HistoryEntry[], game: Game, frames: Game[]) {
  if (game.stage !== "Hand Complete")
    return history.filter((h) => h.game.id !== game.id);
  return [
    // Earlier layouts stay undoable but their superseded decisions do not enter replay.
    {
      game,
      frames: [
        ...frames.filter((f) => f.layoutRevision === game.layoutRevision),
        game,
      ],
    },
    ...history.filter((h) => h.game.id !== game.id),
  ];
}
const stages = [
  "Preflop",
  "Flop",
  "Turn",
  "River",
  "Showdown",
  "Hand Complete",
];
const statuses = [
  "Waiting",
  "Fold",
  "Check",
  "Call",
  "Bet",
  "Raise",
  "All-in",
  "Out",
];
const money = (n: unknown) =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
function validId(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}
export function parseProfiles(data: unknown): Profile[] {
  if (data === undefined) return [];
  if (
    !Array.isArray(data) ||
    data.some(
      (p) =>
        !p ||
        !validId(p.id) ||
        typeof p.name !== "string" ||
        !p.name.trim() ||
        p.name.length > 24 ||
        typeof p.note !== "string" ||
        p.note.length > 500 ||
        (p.trait !== undefined && !traits.includes(p.trait)) ||
        (p.archived !== undefined && typeof p.archived !== "boolean"),
    ) ||
    new Set(data.map((p) => p.id)).size !== data.length
  )
    throw new Error("固定玩家档案无效");
  return data;
}
function validFrame(value: unknown): value is Game {
  if (!value || typeof value !== "object") return false;
  const g = value as Game;
  if (
    typeof g.id !== "string" ||
    !Number.isFinite(g.started) ||
    (g.layoutRevision !== undefined && !money(g.layoutRevision)) ||
    !Number.isInteger(g.number) ||
    !Array.isArray(g.players) ||
    g.players.length < 2 ||
    g.players.length > 10 ||
    !Array.isArray(g.board) ||
    g.board.length !== 5 ||
    !Array.isArray(g.dead) ||
    !Array.isArray(g.events) ||
    !Array.isArray(g.awards) ||
    !g.equities ||
    !g.config ||
    !stages.includes(g.stage)
  )
    return false;
  if (
    ![
      g.currentBet,
      g.lastFullRaise,
      g.finalPot,
      g.config.sb,
      g.config.bb,
      g.config.ante,
    ].every(money) ||
    g.config.bb <= 0 ||
    !Array.isArray(g.config.players) ||
    typeof g.awaiting !== "boolean" ||
    typeof g.runout !== "boolean"
  )
    return false;
  if (
    g.players.some(
      (p) =>
        !p ||
        (p.handNote !== undefined &&
          (typeof p.handNote !== "string" || p.handNote.length > 240)) ||
        (p.profileId !== undefined && !validId(p.profileId)) ||
        typeof p.name !== "string" ||
        !Number.isInteger(p.id) ||
        typeof p.position !== "string" ||
        !statuses.includes(p.status) ||
        typeof p.folded !== "boolean" ||
        typeof p.out !== "boolean" ||
        !Array.isArray(p.hole) ||
        p.hole.length !== 2 ||
        ![p.stack, p.initial, p.street, p.committed].every(money),
    )
  )
    return false;
  const profiles = g.players.flatMap((p) => (p.profileId ? [p.profileId] : []));
  if (new Set(profiles).size !== profiles.length) return false;
  const ids = new Set(g.players.map((p) => p.id));
  if (
    ids.size !== g.players.length ||
    !ids.has(g.config.heroId) ||
    (g.config.bottomSeat !== undefined && !ids.has(g.config.bottomSeat)) ||
    !ids.has(g.button) ||
    (g.actor !== null && !ids.has(g.actor))
  )
    return false;
  if (
    g.events.some(
      (e) =>
        !e ||
        !Number.isFinite(e.at) ||
        !stages.includes(e.stage) ||
        typeof e.description !== "string" ||
        (e.decision !== undefined &&
          (!e.decision ||
            !ids.has(e.decision.id) ||
            e.stage !== e.decision.street ||
            !stages.slice(0, 4).includes(e.stage) ||
            !statuses.slice(1, 7).includes(e.decision.action) ||
            typeof e.decision.canRaise !== "boolean" ||
            (e.decision.jam !== undefined &&
              typeof e.decision.jam !== "boolean") ||
            (e.decision.reads !== undefined &&
              (!Array.isArray(e.decision.reads) ||
                e.decision.reads.length > 10 ||
                e.decision.reads.some(
                  (r) => !r || !ids.has(r.id) || !traits.includes(r.trait),
                ))) ||
            ![
              e.decision.amount,
              e.decision.to,
              e.decision.facing,
              e.decision.owed,
              e.decision.pot,
              e.decision.effective,
              e.decision.opponents,
            ].every(money))),
    )
  )
    return false;
  if (
    g.awards.some(
      (a) =>
        !a ||
        !money(a.amount) ||
        !money(a.pot) ||
        !Array.isArray(a.winners) ||
        !a.winners.length ||
        a.winners.some((id) => !ids.has(id)),
    )
  )
    return false;
  if (
    Object.values(g.equities).some(
      (r) =>
        !r ||
        ![r.win, r.tie, r.lose, r.equity].every(
          (n) => Number.isFinite(n) && n >= 0 && n <= 1,
        ) ||
        !money(r.samples) ||
        !Number.isFinite(r.ms) ||
        !Number.isFinite(r.error),
    )
  )
    return false;
  try {
    validateCards(
      compact([...g.board, ...g.dead, ...g.players.flatMap((p) => p.hole)]),
    );
  } catch {
    return false;
  }
  return true;
}
export function parseHistory(file: unknown): HistoryEntry[] {
  if (
    !file ||
    typeof file !== "object" ||
    (file as { version?: unknown }).version !== 1 ||
    !Array.isArray((file as { history?: unknown }).history)
  )
    throw new Error("不支持的历史文件格式");
  const entries = (file as { history: HistoryEntry[] }).history;
  if (
    entries.some(
      (e) =>
        !e ||
        !validFrame(e.game) ||
        e.game.stage !== "Hand Complete" ||
        !Array.isArray(e.frames) ||
        !e.frames.length ||
        e.frames.some((f) => !validFrame(f) || f.id !== e.game.id),
    )
  )
    throw new Error("历史牌局内容无效");
  return entries;
}
export const useApp = create<Store>((set, get) => ({
  ...initial,
  ready: false,
  error: null,
  saving: false,
  load: () => {
    if (restoring) return restoring;
    restoring = (async () => {
      try {
        const saved = await readLocal<Saved>("app");
        if (saved) {
          if (saved.version !== 1)
            throw new Error("不支持的数据版本，请使用兼容版本恢复");
          if (
            (saved.current !== null && !validFrame(saved.current)) ||
            !Array.isArray(saved.past) ||
            !saved.past.every(validFrame) ||
            !Array.isArray(saved.future) ||
            !saved.future.every(validFrame) ||
            ![5000, 20000, 100000].includes(saved.iterations) ||
            !["dark", "light"].includes(saved.theme)
          )
            throw new Error("本地牌局格式无效");
          parseHistory({ version: 1, history: saved.history });
          set({ ...saved, profiles: parseProfiles(saved.profiles) });
        }
        set({ ready: true, error: null });
      } catch (e) {
        set({ error: "恢复数据失败：" + String(e) });
      } finally {
        restoring = null;
      }
    })();
    return restoring;
  },
  createGame: (config) => {
    try {
      const current = startGame(config, (get().current?.number ?? 0) + 1);
      set({ current, past: [], future: [], error: null });
      persist();
    } catch (e) {
      set({ error: String((e as Error).message) });
    }
  },
  change: (fn) => {
    const { current, past, history } = get();
    if (!current) return;
    try {
      const game = fn(current),
        frames = [...past, current];
      set({
        current: game,
        past: frames,
        future: [],
        history: archive(history, game, frames),
        error: null,
      });
      persist();
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
  next: () => {
    const { current } = get();
    if (!current) return;
    try {
      set({ current: nextHand(current), past: [], future: [], error: null });
      persist();
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
  undo: () => {
    const { past, current, future, history } = get();
    if (!past.length || !current) return;
    const game = past.at(-1)!;
    set({
      current: game,
      past: past.slice(0, -1),
      future: [current, ...future],
      history: archive(history, game, past.slice(0, -1)),
    });
    persist();
  },
  redo: () => {
    const { past, current, future, history } = get();
    if (!future.length || !current) return;
    const frames = [...past, current],
      game = future[0];
    set({
      current: game,
      past: frames,
      future: future.slice(1),
      history: archive(history, game, frames),
    });
    persist();
  },
  equity: (street, key, result) => {
    const { current, iterations } = get();
    if (
      !current ||
      JSON.stringify(equityInputForGame(current, iterations)) !== key
    )
      return;
    const game = {
      ...current,
      equities: { ...current.equities, [street]: result },
    };
    set({ current: game });
    persist();
  },
  historyEquity: (id, street, result) => {
    const { history, current } = get();
    const entry = history.find((e) => e.game.id === id);
    if (!entry || entry.game.equities[street]) return;
    const game = {
      ...entry.game,
      equities: { ...entry.game.equities, [street]: result },
    };
    set({
      history: history.map((e) =>
        e.game.id === id
          ? { game, frames: [...e.frames.slice(0, -1), game] }
          : e,
      ),
      ...(current?.id === id && current.stage === "Hand Complete"
        ? { current: game }
        : {}),
    });
    persist();
  },
  setIterations: (n) => {
    set({ iterations: n });
    persist();
  },
  setTheme: (theme) => {
    set({ theme });
    persist();
  },
  saveProfile: (profile) => {
    const list = get().profiles;
    const candidate = { ...profile, name: profile.name.trim() };
    try {
      parseProfiles([candidate]);
    } catch {
      set({ error: "请输入有效的固定玩家名称" });
      return false;
    }
    if (
      list.some(
        (p) =>
          p.id !== candidate.id &&
          p.name.toLowerCase() === candidate.name.toLowerCase(),
      )
    ) {
      set({ error: "同名档案已存在，请用不同昵称区分" });
      return false;
    }
    set({
      profiles: list.some((p) => p.id === candidate.id)
        ? list.map((p) => (p.id === candidate.id ? candidate : p))
        : [...list, candidate],
      error: null,
    });
    persist();
    return true;
  },
  importHistory: (entries, profiles = []) => {
    const roster = new Map(get().profiles.map((p) => [p.id, p]));
    for (const p of parseProfiles(profiles))
      if (!roster.has(p.id)) roster.set(p.id, p);
    for (const { game } of entries)
      for (const p of game.players) {
        if (p.profileId && !roster.has(p.profileId))
          roster.set(p.profileId, {
            id: p.profileId,
            name: p.name.trim().slice(0, 24) || "固定玩家",
            note: "",
          });
      }
    const map = new Map(get().history.map((e) => [e.game.id, e]));
    entries.forEach((e) => map.set(e.game.id, e));
    set({
      profiles: [...roster.values()],
      history: [...map.values()].sort(
        (a, b) => b.game.started - a.game.started,
      ),
    });
    persist();
  },
  clearHistory: () => {
    set({ history: [] });
    persist();
  },
  clearError: () => set({ error: null }),
}));
