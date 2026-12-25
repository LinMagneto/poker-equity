import { compact, type Card, validateCards } from "./cards";
import { evaluate } from "./evaluator";
import { calculatePots, uncalled } from "./pots";
import { nextSeat, orderFrom, positions } from "./seats";
import type { EquityResult } from "./equity";

export type Street = "Preflop" | "Flop" | "Turn" | "River";
export type Stage = Street | "Showdown" | "Hand Complete";
export type Action = "Fold" | "Check" | "Call" | "Bet" | "Raise" | "All-in";
export type PlayerStatus = "Waiting" | Action | "Out";
export const STREETS: Street[] = ["Preflop", "Flop", "Turn", "River"];
export const BOARD_COUNT: Record<Stage, number> = {
  Preflop: 0,
  Flop: 3,
  Turn: 4,
  River: 5,
  Showdown: 5,
  "Hand Complete": 5,
};
export const STAGE_ZH: Record<Stage, string> = {
  Preflop: "翻牌前",
  Flop: "翻牌圈",
  Turn: "转牌圈",
  River: "河牌圈",
  Showdown: "摊牌",
  "Hand Complete": "本局结束",
};
export const ACTION_ZH: Record<PlayerStatus, string> = {
  Waiting: "等待",
  Fold: "弃牌",
  Check: "过牌",
  Call: "跟注",
  Bet: "下注",
  Raise: "加注",
  "All-in": "全下",
  Out: "离桌",
};
export interface PlayerConfig {
  profileId?: string;
  id: number;
  name: string;
  stack: number;
}
export interface GameConfig {
  bottomSeat?: number;
  players: PlayerConfig[];
  heroId: number;
  sb: number;
  bb: number;
  ante: number;
  button: number;
}
export interface Player extends PlayerConfig {
  handNote?: string;
  initial: number;
  position: string;
  street: number;
  committed: number;
  folded: boolean;
  out: boolean;
  status: PlayerStatus;
  actedAt: number | null;
  hole: (Card | null)[];
}
export interface Decision {
  jam?: boolean;
  reads?: import("./behavior").Read[];
  id: number;
  action: Action;
  street: Street;
  amount: number;
  to: number;
  facing: number;
  owed: number;
  pot: number;
  effective: number;
  canRaise: boolean;
  opponents: number;
}
export interface GameEvent {
  decision?: Decision;
  at: number;
  stage: Stage;
  description: string;
}
export interface Award {
  pot: number;
  amount: number;
  winners: number[];
}
export interface Game {
  layoutRevision?: number;
  id: string;
  number: number;
  started: number;
  ended?: number;
  config: GameConfig;
  players: Player[];
  stage: Stage;
  button: number;
  actor: number | null;
  currentBet: number;
  lastFullRaise: number;
  awaiting: boolean;
  runout: boolean;
  board: (Card | null)[];
  dead: Card[];
  events: GameEvent[];
  awards: Award[];
  finalPot: number;
  equities: Partial<Record<Street, EquityResult>>;
}
export const cloneGame = (g: Game): Game => structuredClone(g);
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0;
const money = (p: Player, n: number, street = true) => {
  p.stack -= n;
  p.committed += n;
  if (street) p.street += n;
  if (p.stack === 0) p.status = "All-in";
};
const live = (g: Game) => g.players.filter((p) => !p.folded && !p.out);
const canAct = (p: Player) => !p.folded && !p.out && p.stack > 0;
const activeIds = (g: Game) =>
  g.players
    .filter((p) => !p.out)
    .map((p) => p.id)
    .sort((a, b) => a - b);
export const potTotal = (g: Game) =>
  g.players.reduce((sum, p) => sum + p.committed, 0);
export const getPlayer = (g: Game, id: number) => {
  const p = g.players.find((p) => p.id === id);
  if (!p) throw new Error("无效玩家");
  return p;
};
const event = (g: Game, description: string) =>
  g.events.push({ at: Date.now(), stage: g.stage, description });
function configValid(c: GameConfig) {
  const profiles = c.players.flatMap((p) => (p.profileId ? [p.profileId] : []));
  if (new Set(profiles).size !== profiles.length)
    throw new Error("同一位固定玩家只能占一个座位");
  if (
    c.players.length < 2 ||
    c.players.length > 10 ||
    !c.players.some((p) => p.id === c.heroId) ||
    !c.players.some((p) => p.id === c.button) ||
    new Set(c.players.map((p) => p.id)).size !== c.players.length
  )
    throw new Error("请选择有效玩家、Hero 和庄家");
  if (
    !integer(c.sb) ||
    !integer(c.bb) ||
    c.sb <= 0 ||
    c.bb < c.sb ||
    !integer(c.ante) ||
    c.players.some((p) => !integer(p.stack) || !p.name.trim()) ||
    !Number.isSafeInteger(c.players.reduce((total, p) => total + p.stack, 0))
  )
    throw new Error("筹码和盲注须为有效整数");
  if (c.players.filter((p) => p.stack > 0).length < 2)
    throw new Error("至少需要两位有筹码的玩家");
}
function returnUncalled(g: Game) {
  const refund = uncalled(g.players);
  if (refund) {
    const p = getPlayer(g, refund.id);
    p.street -= refund.amount;
    p.committed -= refund.amount;
    p.stack += refund.amount;
    if (p.status === "All-in") p.status = "Bet";
    event(g, p.name + " 退回未跟注 " + refund.amount);
  }
}
function finish(g: Game, awards: Award[]) {
  g.finalPot = potTotal(g);
  for (const award of awards) {
    const winners = orderFrom(
      activeIds(g),
      nextSeat(activeIds(g), g.button),
    ).filter((id) => award.winners.includes(id));
    const quotient = Math.floor(award.amount / winners.length),
      extra = award.amount % winners.length;
    winners.forEach((id, i) => {
      getPlayer(g, id).stack += quotient + (i < extra ? 1 : 0);
    });
  }
  g.awards = awards;
  g.stage = "Hand Complete";
  g.actor = null;
  g.awaiting = false;
  g.runout = false;
  g.ended = Date.now();
  event(g, "本局结束 · 底池 " + g.finalPot);
}
function resetStreet(g: Game) {
  for (const p of g.players) {
    p.street = 0;
    p.actedAt = null;
    if (canAct(p)) p.status = "Waiting";
  }
  g.currentBet = 0;
  g.lastFullRaise = g.config.bb;
  g.actor = null;
}
function closeRound(g: Game) {
  returnUncalled(g);
  if (live(g).length === 1) {
    finish(g, [{ pot: 0, amount: potTotal(g), winners: [live(g)[0].id] }]);
    return;
  }
  if (g.stage === "River") {
    g.stage = "Showdown";
    g.actor = null;
    g.awaiting = false;
    g.runout = false;
    event(g, "进入摊牌");
    return;
  }
  g.stage = STREETS[STREETS.indexOf(g.stage as Street) + 1];
  resetStreet(g);
  g.awaiting = true;
  g.runout = live(g).filter(canAct).length < 2;
  event(g, "等待 " + g.stage + " 公共牌");
}
function advance(g: Game, after: number) {
  if (live(g).length === 1) {
    closeRound(g);
    return;
  }
  const actionable = live(g).filter(canAct);
  if (actionable.length <= 1) {
    const p = actionable[0];
    const actualBet = Math.max(
      0,
      ...live(g)
        .filter((o) => o.id !== p?.id)
        .map((o) => o.street),
    );
    if (!p || p.street >= actualBet) {
      closeRound(g);
      return;
    }
    g.currentBet = actualBet;
    g.actor = p.id;
    return;
  }
  const pending = actionable
    .filter((p) => p.actedAt === null || p.street < g.currentBet)
    .map((p) => p.id)
    .sort((a, b) => a - b);
  if (!pending.length) {
    closeRound(g);
    return;
  }
  g.actor = nextSeat(pending, after);
}
export function startGame(config: GameConfig, number = 1): Game {
  configValid(config);
  const ids = config.players
    .filter((p) => p.stack > 0)
    .map((p) => p.id)
    .sort((a, b) => a - b);
  const button = ids.includes(config.button)
    ? config.button
    : nextSeat(ids, config.button);
  const pos = positions(ids, button);
  const players = config.players.map((p) => ({
    ...p,
    initial: p.stack,
    position: pos[p.id] ?? "OUT",
    street: 0,
    committed: 0,
    folded: p.stack === 0,
    out: p.stack === 0,
    status: (p.stack === 0 ? "Out" : "Waiting") as PlayerStatus,
    actedAt: null,
    hole: [null, null],
  }));
  const g: Game = {
    id:
      globalThis.crypto?.randomUUID?.() ??
      Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join(""),
    number,
    started: Date.now(),
    config: structuredClone(config),
    players,
    stage: "Preflop",
    button,
    actor: null,
    currentBet: config.bb,
    lastFullRaise: config.bb,
    awaiting: false,
    runout: false,
    board: Array(5).fill(null),
    dead: [],
    events: [],
    awards: [],
    finalPot: 0,
    equities: {},
  };
  const ordered = orderFrom(ids, button);
  const sb = getPlayer(g, ordered[ids.length === 2 ? 0 : 1]),
    bb = getPlayer(g, ordered[ids.length === 2 ? 1 : 2]);
  for (const p of players.filter((p) => !p.out)) {
    const ante = Math.min(p.stack, config.ante);
    if (ante) money(p, ante, false);
  }
  money(sb, Math.min(sb.stack, config.sb));
  money(bb, Math.min(bb.stack, config.bb));
  event(
    g,
    "新牌局 · " +
      sb.name +
      " SB " +
      sb.street +
      " · " +
      bb.name +
      " BB " +
      bb.street +
      (config.ante ? " · Ante " + config.ante : ""),
  );
  advance(g, bb.id);
  return g;
}
export function legalActions(g: Game) {
  const p = g.actor === null ? null : getPlayer(g, g.actor);
  if (
    !p ||
    g.awaiting ||
    g.stage === "Showdown" ||
    g.stage === "Hand Complete" ||
    g.board.slice(0, BOARD_COUNT[g.stage]).some((c) => c === null)
  )
    return null;
  const owed = Math.max(0, g.currentBet - p.street),
    call = Math.min(owed, p.stack);
  const maxTo = p.street + p.stack,
    minTo = g.currentBet === 0 ? g.config.bb : g.currentBet + g.lastFullRaise;
  const reopened =
    p.actedAt === null || g.currentBet - p.actedAt >= g.lastFullRaise;
  const canRaise =
    reopened &&
    live(g).some((o) => o.id !== p.id && canAct(o)) &&
    maxTo > g.currentBet;
  return {
    id: p.id,
    owed,
    call,
    maxTo,
    minTo,
    check: owed === 0,
    canRaise,
    allIn: maxTo <= g.currentBet || canRaise,
    fullRaise: canRaise && maxTo >= minTo,
  };
}
export function act(
  original: Game,
  id: number,
  action: Action,
  target?: number,
): Game {
  // Betting mutates only seat balances/status, game scalars and newly appended events.
  const g: Game = {
      ...original,
      players: original.players.map((p) => ({ ...p })),
      events: original.events.slice(),
    },
    legal = legalActions(g);
  if (!legal || legal.id !== id) throw new Error("当前不是该玩家的行动回合");
  const p = getPlayer(g, id);
  let amount = 0;
  switch (action) {
    case "Fold":
      p.folded = true;
      p.status = "Fold";
      break;
    case "Check":
      if (!legal.check) throw new Error("有未跟注金额");
      p.status = "Check";
      break;
    case "Call":
      if (!legal.owed) throw new Error("无需跟注，请过牌");
      amount = legal.call;
      p.status = "Call";
      break;
    case "Bet":
    case "Raise":
    case "All-in": {
      if (action === "All-in" && !legal.allIn) throw new Error("不能重新加注");
      const to = action === "All-in" ? legal.maxTo : target;
      if (
        to === undefined ||
        !integer(to) ||
        to <= p.street ||
        to > legal.maxTo
      )
        throw new Error("下注金额无效");
      if (action !== "All-in" && (action === "Bet") !== (g.currentBet === 0))
        throw new Error("请选择正确的下注类型");
      if (to <= g.currentBet) {
        if (action !== "All-in") throw new Error("加注必须高于最高下注");
      } else {
        if (!legal.canRaise) throw new Error("下注权尚未重新开放");
        if (to < legal.minTo && to !== legal.maxTo)
          throw new Error("低于最小合法加注 " + legal.minTo);
        const increase = to - g.currentBet;
        if (increase >= g.lastFullRaise) g.lastFullRaise = increase;
        g.currentBet = to;
      }
      amount = to - p.street;
      p.status = action;
      break;
    }
  }
  if (amount) money(p, amount);
  p.actedAt = g.currentBet;
  event(
    g,
    p.name +
      " " +
      action +
      (amount ? " " + amount + "（至 " + p.street + "）" : ""),
  );
  const others = live(original).filter((o) => o.id !== id);
  g.events[g.events.length - 1].decision = {
    id,
    action,
    street: g.stage as Street,
    amount,
    to: p.street,
    jam: p.stack === 0 && amount > 0,
    facing: original.currentBet,
    owed: legal.owed,
    pot: potTotal(original),
    effective: Math.min(
      getPlayer(original, id).stack,
      Math.max(
        0,
        ...others.map(
          (o) =>
            o.stack + Math.max(0, o.street - getPlayer(original, id).street),
        ),
      ),
    ),
    canRaise: legal.canRaise,
    opponents: others.length,
  };
  advance(g, id);
  return g;
}
export function validateKnown(g: Game) {
  const known = compact([
    ...g.players.flatMap((p) => p.hole),
    ...g.board,
    ...g.dead,
  ]);
  validateCards(known);
  const needed =
    5 -
    compact(g.board).length +
    live(g).reduce((sum, p) => sum + 2 - compact(p.hole).length, 0);
  if (known.length + needed > 52)
    throw new Error("剩余牌不足以补齐手牌和公共牌");
}
export function notePlayer(original: Game, id: number, note: string) {
  const g = cloneGame(original),
    p = getPlayer(g, id);
  if (!p.profileId || note.length > 240) throw new Error("本局观察无效");
  p.handNote = note;
  event(g, p.name + " 更新本局观察");
  return g;
}
export function bindProfile(
  original: Game,
  id: number,
  profile?: { id: string; name: string },
): Game {
  if (original.stage === "Hand Complete") throw new Error("请在结算前绑定玩家");
  if (
    profile &&
    original.players.some((p) => p.id !== id && p.profileId === profile.id)
  )
    throw new Error("固定玩家已在其他座位");
  const g = cloneGame(original),
    p = getPlayer(g, id);
  p.profileId = profile?.id;
  if (profile) p.name = profile.name;
  const seat = g.config.players.find((o) => o.id === id)!;
  seat.name = p.name;
  seat.profileId = p.profileId;
  event(
    g,
    p.position + " " + p.name + (profile ? " 绑定固定玩家" : " 取消绑定"),
  );
  return g;
}
export function setHole(
  original: Game,
  id: number,
  cards: (Card | null)[],
): Game {
  if (
    (original.stage === "Hand Complete" && live(original).length > 1) ||
    cards.length !== 2
  )
    throw new Error("不能修改手牌");
  const g = cloneGame(original);
  getPlayer(g, id).hole = cards;
  validateKnown(g);
  event(g, getPlayer(g, id).name + " 手牌更新");
  return g;
}
export function setDead(original: Game, dead: Card[]): Game {
  if (original.stage === "Hand Complete") throw new Error("本局已结束");
  const g = cloneGame(original);
  g.dead = dead;
  validateKnown(g);
  event(g, "死牌更新");
  return g;
}
export function setBoard(original: Game, cards: (Card | null)[]): Game {
  if (original.stage === "Hand Complete" || cards.length !== 5)
    throw new Error("不能修改公共牌");
  const g = cloneGame(original);
  const max = g.runout ? 5 : BOARD_COUNT[g.stage];
  if (cards.slice(max).some((c) => c !== null))
    throw new Error("请先完成当前下注轮");
  g.board = cards;
  validateKnown(g);
  event(g, "公共牌更新");
  if (
    g.awaiting &&
    cards.slice(0, BOARD_COUNT[g.stage]).every((c) => c !== null)
  ) {
    g.awaiting = false;
    if (g.runout) {
      while (
        g.stage !== "River" &&
        cards
          .slice(
            0,
            BOARD_COUNT[STREETS[STREETS.indexOf(g.stage as Street) + 1]],
          )
          .every((c) => c !== null)
      ) {
        g.stage = STREETS[STREETS.indexOf(g.stage as Street) + 1];
        event(g, g.stage + " 公共牌已录入");
      }
      if (g.stage === "River") {
        g.stage = "Showdown";
        g.runout = false;
        event(g, "进入摊牌");
      } else {
        g.stage = STREETS[STREETS.indexOf(g.stage as Street) + 1];
        g.awaiting = true;
      }
    } else {
      const ids = live(g)
        .filter(canAct)
        .map((p) => p.id)
        .sort((a, b) => a - b);
      g.actor = nextSeat(ids, g.button);
    }
  }
  return g;
}
export function settle(original: Game, manual?: number[][]): Game {
  if (original.stage !== "Showdown" || compact(original.board).length !== 5)
    throw new Error("需要完整公共牌并进入摊牌");
  const g = cloneGame(original),
    pots = calculatePots(g.players);
  const awards = pots.map((pot, i) => {
    let winners = manual?.[i];
    const eligible = pot.eligible;
    if (eligible.length === 1) winners = eligible;
    else if (
      eligible.every((id) => compact(getPlayer(g, id).hole).length === 2)
    ) {
      const scores = eligible.map((id) =>
        evaluate([...compact(getPlayer(g, id).hole), ...compact(g.board)]),
      );
      winners = eligible.filter((_, j) => scores[j] === Math.max(...scores));
    }
    if (
      !winners?.length ||
      new Set(winners).size !== winners.length ||
      winners.some((id) => !eligible.includes(id))
    )
      throw new Error("请选择各底池的合法获胜玩家");
    return { pot: i, amount: pot.amount, winners };
  });
  finish(g, awards);
  return g;
}
export function correctStack(original: Game, id: number, stack: number): Game {
  if (!integer(stack) || original.stage === "Hand Complete")
    throw new Error("无效筹码修正");
  const g = cloneGame(original),
    p = getPlayer(g, id);
  if (p.out) throw new Error("离桌玩家可在新牌局设置中调整");
  const delta = stack - p.stack;
  if (!integer(p.initial + delta)) throw new Error("修正后初始筹码不足");
  p.initial += delta;
  p.stack = stack;
  if (!p.folded) {
    if (!stack) p.status = "All-in";
    else if (p.status === "All-in") p.status = "Waiting";
  }
  event(g, p.name + " 筹码修正 " + (delta >= 0 ? "+" : "") + delta);
  if (g.awaiting) g.runout = live(g).filter(canAct).length < 2;
  if (!g.awaiting && g.actor !== null) {
    if (!canAct(getPlayer(g, g.actor))) advance(g, g.actor);
    else if (live(g).filter(canAct).length <= 1) advance(g, g.actor);
  }
  return g;
}
export function nextHand(g: Game): Game {
  if (g.stage !== "Hand Complete") throw new Error("请先完成本局");
  const players = g.players.map((p) => ({
    id: p.id,
    name: p.name,
    profileId: p.profileId,
    stack: p.stack,
  }));
  const ids = players
    .filter((p) => p.stack > 0)
    .map((p) => p.id)
    .sort((a, b) => a - b);
  return startGame(
    { ...g.config, players, button: nextSeat(ids, g.button) },
    g.number + 1,
  );
}
export function heroMetrics(g: Game) {
  const hero = getPlayer(g, g.config.heroId);
  const call =
    hero.folded ||
    hero.out ||
    g.awaiting ||
    g.stage === "Showdown" ||
    g.stage === "Hand Complete"
      ? 0
      : Math.min(hero.stack, Math.max(0, g.currentBet - hero.street));
  const hypothetical = g.players.map((p) =>
    p.id === hero.id ? { ...p, committed: p.committed + call } : p,
  );
  const eligiblePots = calculatePots(hypothetical).filter((p) =>
    p.eligible.includes(hero.id),
  );
  const eligible = eligiblePots.reduce((sum, p) => sum + p.amount, 0);
  // Subtract uncalled excess of the hero if this is the only contributor in its layer.
  const accessible = hero.folded ? 0 : Math.max(0, eligible);
  const potOdds = call && accessible ? call / accessible : 0;
  const effective = Math.min(
    hero.stack,
    Math.max(
      0,
      ...live(g)
        .filter((p) => p.id !== hero.id)
        .map((p) => p.stack),
    ),
  );
  return {
    call,
    eligible: accessible,
    eligiblePots,
    potOdds,
    bb: hero.stack / g.config.bb,
    spr: accessible ? effective / Math.max(1, accessible - call) : null,
  };
}
