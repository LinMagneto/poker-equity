import {
  act,
  getPlayer,
  heroMetrics,
  legalActions,
  potTotal,
  type Action,
  type Decision,
  type Game,
  type Street,
} from "./game";
import { evaluateUnchecked } from "./evaluator";
import { DECK, cardLabel, rank, suit, type Card } from "./cards";
import { equityInputForGame, potEquity } from "./analysis";
import { calculateEquity } from "./equity";
import { calculatePots } from "./pots";
import { features, modelFor, preflopPower } from "./ranges";
import {
  aggressive,
  collectStats,
  decisions,
  style,
  type Profile,
  type Stats,
} from "./profiles";
import {
  clamp,
  earlier,
  learn,
  response,
  shift,
  type Behavior,
  type Read,
} from "./behavior";

export interface Choice {
  action: Action;
  to: number;
  amount: number;
}
export type AdviceInput = {
  game: Game;
  reads: Read[];
  stats: Map<string, Stats>;
  behavior: Map<string, Behavior>;
  actual?: Decision;
};
export function readsFor(g: Game, profiles: Profile[]): Read[] {
  return g.players.flatMap((p) => {
    const trait = profiles.find((o) => o.id === p.profileId)?.trait;
    return trait && !p.folded && !p.out && p.id !== g.config.heroId
      ? [{ id: p.id, trait }]
      : [];
  });
}
export function prepare(
  g: Game,
  history: readonly { game: Game }[],
  reads: Read[],
  actual?: Decision,
): AdviceInput {
  const past = earlier(history, g);
  return {
    game: g,
    reads,
    stats: collectStats(past),
    behavior: learn(past),
    actual,
  };
}
export function choices(g: Game): Choice[] {
  const legal = legalActions(g);
  if (!legal || legal.id !== g.config.heroId) return [];
  const p = getPlayer(g, legal.id);
  const list: Choice[] = [];
  const add = (action: Action, to: number) =>
    list.push({ action, to, amount: to - p.street });
  if (!legal.check) add("Fold", p.street);
  add(
    legal.check ? "Check" : legal.call === p.stack ? "All-in" : "Call",
    p.street + legal.call,
  );
  if (legal.canRaise) {
    const cover = Math.max(
      ...g.players
        .filter((o) => !o.folded && !o.out && o.id !== legal.id)
        .map((o) => o.street + o.stack),
    );
    const targets = new Set([
      legal.minTo,
      ...[1 / 3, 0.5, 0.75, 1].map(
        (f) => g.currentBet + Math.round((potTotal(g) + legal.call) * f),
      ),
    ]);
    for (const to of targets)
      if (
        to >= legal.minTo &&
        to < legal.maxTo &&
        (to <= cover || to === legal.minTo)
      )
        add(g.currentBet ? "Raise" : "Bet", to);
    add("All-in", legal.maxTo);
  }
  return list;
}

function riverCeiling(board: Card[]) {
  if (board.length !== 5) return Infinity;
  const deck = DECK.filter((c) => !board.includes(c));
  let ceiling = 0;
  for (let i = 0; i < deck.length; i++)
    for (let j = i + 1; j < deck.length; j++)
      ceiling = Math.max(
        ceiling,
        evaluateUnchecked([...board, deck[i], deck[j]]),
      );
  return ceiling;
}
function power(h: Card[], board: Card[], ceiling: number) {
  if (board.length === 5 && evaluateUnchecked([...h, ...board]) === ceiling)
    return 1;
  if (!board.length) return preflopPower(h) ** 1.45;
  const { made, draw } = features(h, board);
  return clamp(
    made +
      draw * 0.48 +
      (made < 0.35 ? (Math.max(...h.map(rank)) - 2) * 0.009 : 0),
  );
}
export function texture(h: Card[], board: Card[]) {
  const blocker = h.find(
    (c) =>
      rank(c) === 14 && board.filter((b) => suit(b) === suit(c)).length >= 3,
  );
  const draw = board.length ? features(h, board).draw : 0;
  return {
    blocker: blocker === undefined ? undefined : cardLabel(blocker),
    draw,
  };
}
type Rate = { n: number; fold: number; raise: number };
type Sample = {
  strength: number[];
  scores: number[];
  randoms: number[];
  w: number;
};
type Sum = {
  total: number;
  sq: number;
  fold: number;
  raise: number;
  loss: number;
  foldReturn: number;
  responses: Rate[];
};
// Partition shared samples depth first. Only one path of game snapshots lives at a time.
// After one opposing bet/raise, finish this round by calls/folds, then run out the board.
function branch(
  input: AdviceInput,
  ids: number[],
  g: Game,
  raised: boolean,
  depth: number,
  samples: Sample[],
  sum: Sum,
  seen = 0,
) {
  const initial = input.game,
    hero = getPlayer(g, ids[0]),
    start = getPlayer(initial, hero.id).stack;
  const legal = legalActions(g);
  if (hero.folded || !legal) {
    const ended = g.stage === "Hand Complete";
    const pools =
      hero.folded || ended
        ? []
        : calculatePots(g.players)
            .filter((p) => p.eligible.includes(hero.id))
            .map((p) => ({
              amount: p.amount,
              others: p.eligible
                .filter((id) => id !== hero.id)
                .map((id) => ids.indexOf(id)),
            }));
    for (const { scores, w } of samples) {
      let profit = hero.stack - start;
      for (const pool of pools) {
        let split = 1;
        for (const i of pool.others) {
          if (scores[i] > scores[0]) {
            split = 0;
            break;
          }
          if (scores[i] === scores[0]) split++;
        }
        if (split) profit += pool.amount / split;
      }
      sum.total += profit * w;
      sum.sq += profit ** 2 * w;
      if (profit < 0) sum.loss += w;
      if (ended && !hero.folded) {
        sum.fold += w;
        sum.foldReturn += profit * w;
      }
      if (raised) sum.raise += w;
    }
    return;
  }
  const id = legal.id,
    i = ids.indexOf(id),
    p = getPlayer(g, id);
  const canAttack = legal.canRaise && !raised;
  const street = g.stage as Street;
  const actions = decisions(g).filter((a) => a.street === street);
  const attacks = actions.filter(aggressive);
  const last = attacks.at(-1);
  const b = input.behavior.get(p.profileId ?? "");
  const trait = input.reads.find((r) => r.id === id)?.trait;
  const price = legal.call / Math.max(1, potTotal(g) - legal.call);
  const base = response(
    {
      street,
      position: p.position,
      price,
      raised: attacks.length > (street === "Preflop" ? 0 : 1),
      jam: !!last?.jam || last?.action === "All-in",
      checked: actions.some((a) => a.id === id && a.action === "Check"),
      canRaise: canAttack,
    },
    b,
    trait,
  );
  const stab =
    ((b?.bets.raise ?? 0) + 6) / ((b?.bets.n ?? 0) + 18) +
    ((trait === "激进施压" ? 0.14 : trait === "强牌慢打" ? -0.1 : 0) * 20) /
      (20 + (b?.bets.n ?? 0));
  const target = Math.min(
    legal.maxTo,
    Math.max(
      legal.minTo,
      g.currentBet + Math.round((potTotal(g) + legal.call) * 0.66),
    ),
  );
  const branches = new Map<Action, Sample[]>();
  const pressure = last
    ? Math.min(last.to - last.facing, legal.call) /
      Math.max(1, last.pot + last.owed)
    : 0;
  const overbet = Math.max(0, pressure - 1);
  for (const sample of samples) {
    const s = sample.strength[i];
    let action: Action = legal.check ? "Check" : "Call";
    if (i === 0) {
      // Hero's continuation policy sees only the current board, never sampled runouts.
      if (
        !legal.check &&
        s < 0.22 + (0.65 * legal.call) / (potTotal(g) + legal.call)
      )
        action = "Fold";
    } else {
      const u = sample.randoms[depth];
      const normal =
        clamp(base.fold + (0.48 - s) * 0.96, 0.005, 0.99) * (1 - s ** 5);
      // A deep shove should retain a much narrower calling range than a pot bet.
      const keep =
        street === "Preflop"
          ? s ** (4 * Math.log1p(overbet))
          : Math.exp(-Math.log1p(overbet) * 4 * (1 - s));
      const fold = legal.check ? 0 : 1 - (1 - normal) * keep;
      const attack = canAttack
        ? (legal.check ? stab : base.raise) * (0.3 + 2.9 * s ** 3) * keep
        : 0;
      if (u < fold) action = "Fold";
      else if (u > 1 - attack) action = g.currentBet ? "Raise" : "Bet";
      if (!(seen & (1 << i))) {
        const row = sum.responses[i - 1];
        row.n += sample.w;
        if (action === "Fold") row.fold += sample.w;
        if (action === "Raise" || action === "Bet") row.raise += sample.w;
      }
    }
    const group = branches.get(action);
    if (group) group.push(sample);
    else branches.set(action, [sample]);
  }
  for (const [action, group] of branches) {
    branch(
      input,
      ids,
      act(g, id, action, target),
      raised || action === "Raise" || action === "Bet",
      depth + 1,
      group,
      sum,
      seen | (1 << i),
    );
  }
}
function randomStream(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const rate = (): Rate => ({ fold: 0, raise: 0, n: 0 });
const normalize = (r: Rate) => ({
  fold: r.n ? r.fold / r.n : 0,
  raise: r.n ? r.raise / r.n : 0,
  call: r.n ? Math.max(0, 1 - (r.fold + r.raise) / r.n) : 0,
  observed: r.n > 0,
});
function strategy(
  choice: Choice,
  game: Game,
  equity: number,
  draw: number,
  attackRate: number,
  continuation: number | null,
) {
  const { action, to } = choice;
  if (action === "Fold") return "控制损失";
  if (action === "Check")
    return equity > 0.7 && attackRate > 0.2 ? "慢打诱导" : "过牌控池";
  if (to <= game.currentBet) {
    if (game.stage === "River" && equity < 0.55) return "抓诈唬";
    if (equity > 0.75 && attackRate > 0.15) return "跟注诱导";
    return draw && equity < 0.5
      ? "跟注听牌"
      : game.stage === "River"
        ? "跟注摊牌"
        : "跟注继续";
  }
  if (continuation !== null && continuation < 0) {
    if (game.stage === "Preflop") return "翻前施压";
    if (draw) return "半诈唬";
    return equity < 0.4 ? "诈唬" : "依赖弃牌";
  }
  if (equity >= 0.58)
    return choice.action === "Raise" ? "价值加注" : "价值下注";
  if (game.stage === "Preflop") return equity < 0.34 ? "翻前施压" : "主动加注";
  return equity < 0.4
    ? draw
      ? "半诈唬"
      : "诈唬"
    : draw
      ? "半诈唬"
      : "保护手牌";
}
export function advise(input: AdviceInput) {
  const { game: g, actual } = input;
  const options = choices(g),
    eq = equityInputForGame(g, 5000);
  if (!options.length || !eq) throw Error("需轮到 Hero 行动并录入两张手牌");
  const hero = getPlayer(g, g.config.heroId);
  const rivals = g.players.filter(
    (p) => !p.folded && !p.out && p.id !== hero.id,
  );
  const ids = [hero.id, ...rivals.map((p) => p.id)];
  const info = rivals.map((p) => {
    const b = input.behavior.get(p.profileId ?? "");
    const trait = input.reads.find((r) => r.id === p.id)?.trait;
    const stats = input.stats.get(p.profileId ?? "");
    return {
      name: p.name,
      position: p.position,
      stack: p.stack,
      invested: p.committed,
      trait,
      style: stats && stats.pre >= 15 ? style(stats) : undefined,
      opportunities: b?.total.n ?? 0,
      shift: b ? shift(b) : 0,
    };
  });
  eq.models = rivals.map((p, i) => ({
    ...modelFor(g, p, input.stats.get(p.profileId ?? "")),
    trait: info[i].trait,
  }));
  const metrics = heroMetrics(g);
  const original = options.length;
  let actualIndex = -1;
  if (actual) {
    actualIndex = options.findIndex((c) =>
      actual.action === "Fold"
        ? c.action === "Fold"
        : c.action !== "Fold" && c.to === actual.to,
    );
    if (actualIndex < 0) {
      act(g, hero.id, actual.action, actual.to);
      actualIndex =
        options.push({
          action: actual.action,
          to: actual.to,
          amount: actual.amount,
        }) - 1;
    }
  }
  const initial = {
    ...g,
    equities: {},
    events: g.events.filter((e) => e.decision?.street === g.stage),
  };
  const samples: Sample[] = [];
  const sums = options.map(() => ({
    total: 0,
    sq: 0,
    fold: 0,
    raise: 0,
    loss: 0,
    foldReturn: 0,
    responses: rivals.map(rate),
  }));
  let weight = 0,
    square = 0;
  const draws = randomStream(314159),
    replies = randomStream(271828);
  const ceiling = riverCeiling(eq.board);
  const hPower = power(eq.hero, eq.board, ceiling);
  const closed = rivals.every((p) => !p.stack);
  const equity = calculateEquity(
    eq,
    draws,
    (hands, scores, w) => {
      const strength = [
        hPower,
        ...hands.map((h) => power(h, eq.board, ceiling)),
      ];
      const randoms = Array.from({ length: 2 * ids.length + 2 }, replies);
      weight += w;
      square += w * w;
      samples.push({ strength, scores, randoms, w });
    },
    closed ? 50000 : 0,
  );
  options.forEach((c, i) =>
    branch(
      input,
      ids,
      act(initial, hero.id, c.action, c.to),
      false,
      0,
      samples,
      sums[i],
    ),
  );
  const share = metrics.eligible
    ? metrics.eligiblePots.reduce(
        (a, p) => a + p.amount * (potEquity(g, p, equity) ?? 0),
        0,
      ) / metrics.eligible
    : equity.equity;
  const hand = texture(eq.hero, eq.board);
  const cover = Math.max(...rivals.map((p) => p.stack + p.street));
  const rows = options.map((choice, i) => {
    const s = sums[i],
      ev = s.total / weight;
    const error = equity.exact
      ? 0
      : Math.sqrt(Math.max(0, s.sq / weight - ev ** 2) * square) / weight;
    const continuation =
      s.fold < weight - 1e-8
        ? (s.total - s.foldReturn) / (weight - s.fold)
        : null;
    const bluffThreshold =
      choice.to > g.currentBet &&
      choice.to <= cover &&
      !rivals.some((p) => p.stack === 0)
        ? choice.amount / (choice.amount + potTotal(g))
        : null;
    return {
      ...choice,
      ev,
      error,
      bluffThreshold,
      loss: s.loss / weight,
      continuation,
      fold: s.fold / weight,
      raise: s.raise / weight,
      responses: s.responses.map(normalize),
      strategy: strategy(
        choice,
        g,
        share,
        hand.draw,
        s.raise / weight,
        continuation,
      ),
    };
  });
  const ranked = rows
    .slice(0, original)
    .sort((a, b) => b.ev - a.ev || a.amount - b.amount);
  const [best, second] = ranked;
  const close =
    !second ||
    best.ev - second.ev <=
      Math.max(2 * (best.error + second.error), 0.1 * g.config.bb);
  const thin = info.some((p) => p.opportunities < 15);
  const confidence =
    close || thin || rivals.length > 2
      ? "低"
      : closed && equity.exact
        ? "较高"
        : "中等";
  return {
    ranked,
    actual: rows[actualIndex] as typeof best | undefined,
    info,
    share,
    hand,
    metrics,
    close,
    thin,
    confidence,
    samples: equity.samples,
    exact: equity.exact,
  };
}
export type Advice = ReturnType<typeof advise>;
