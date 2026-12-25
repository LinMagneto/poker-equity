import type { EquityInput } from "./equity";
import { DECK, rank, suit, type Card } from "./cards";
import { evaluateUnchecked, handName } from "./evaluator";
import type { Decision, Game, Player } from "./game";
import { aggressive, decisions, type Stats } from "./profiles";

export interface RangeModel {
  position: string;
  bb: number;
  seats: number;
  actions: (Decision & {
    raises: number;
    cbet: boolean;
    checkRaise: boolean;
  })[];
  stats?: Stats;
  trait?: import("./behavior").Trait;
}

export function modelFor(g: Game, p: Player, stats?: Stats): RangeModel {
  let raises = 0,
    lastRaiser: number | undefined,
    checked = "";
  const actions: RangeModel["actions"] = [];
  for (const a of decisions(g)) {
    if (a.id === p.id) {
      actions.push({
        ...a,
        raises,
        cbet: a.street === "Flop" && lastRaiser === a.id && a.facing === 0,
        checkRaise: checked === a.street && aggressive(a),
      });
      if (a.action === "Check") checked = a.street;
    }
    if (a.street === "Preflop" && aggressive(a)) {
      raises++;
      lastRaiser = a.id;
    }
  }
  return {
    position: p.position,
    bb: g.config.bb,
    seats: g.players.filter((o) => !o.out).length,
    actions,
    stats,
  };
}

// Approximate starting strength. Rank the 1,326 physical combinations,
// assigning the same percentile to all equivalent suits.
function strength(x: Card, y: Card) {
  const a = Math.max(rank(x), rank(y)),
    b = Math.min(rank(x), rank(y));
  if (a === b) return 20 + 1.65 * a;
  return (
    1.65 * a +
    b +
    (suit(x) === suit(y) ? 2.6 : 0) -
    Math.min(4, (a - b - 1) * 0.8) +
    (a === 14 ? 1.6 : 0)
  );
}
const scores = DECK.flatMap((x, i) =>
  DECK.slice(i + 1).map((y) => strength(x, y)),
).sort((a, b) => b - a);
const percentiles = new Map(
  [...new Set(scores)].map((x) => [
    x,
    (scores.indexOf(x) + scores.lastIndexOf(x) + 1) / (2 * scores.length),
  ]),
);
export function preflopPower(h: Card[]) {
  return 1 - percentiles.get(strength(h[0], h[1]))!;
}
export function gridIndex(h: Card[]) {
  const i = 14 - Math.max(...h.map(rank)),
    j = 14 - Math.min(...h.map(rank));
  return suit(h[0]) === suit(h[1]) ? i * 13 + j : j * 13 + i;
}
export function gridLabel(index: number) {
  const r = "AKQJT98765432",
    i = Math.floor(index / 13),
    j = index % 13;
  return (
    r[Math.min(i, j)] + r[Math.max(i, j)] + (i === j ? "" : i < j ? "s" : "o")
  );
}
export function uniformGrids(input: EquityInput) {
  const known = new Set([
    ...input.hero,
    ...input.board,
    ...input.dead,
    ...input.opponents.flat(),
  ]);
  const deck = DECK.filter((c) => !known.has(c));
  return input.opponents.map((h) => {
    const grid = Array<number>(169).fill(0);
    if (h.length === 2) grid[gridIndex(h)] = 1;
    else if (h.length === 1) for (const c of deck) grid[gridIndex([...h, c])]++;
    else
      deck.forEach((x, i) => {
        for (let j = i + 1; j < deck.length; j++)
          grid[gridIndex([x, deck[j]])]++;
      });
    const total = grid.reduce((a, b) => a + b, 0);
    return grid.map((w) => w / total);
  });
}
export function features(h: Card[], board: Card[]) {
  const all = [...h, ...board],
    value = evaluateUnchecked(all);
  const name = handName(value);
  const kicker = Math.max(...h.map(rank));
  const high = Math.max(...board.map(rank));
  let made =
    name === "高牌"
      ? 0
      : name === "一对"
        ? 0.34
        : name === "两对"
          ? 0.71
          : 0.94;
  if (
    name === "一对" &&
    (h.some((c) => rank(c) === high) ||
      (rank(h[0]) === rank(h[1]) && kicker > high))
  )
    made = 0.62;
  // Discount strength supplied by the board itself on paired textures.
  const boardRanks = board.map(rank);
  const shared = board.length - new Set(boardRanks).size;
  const connects =
    h.some((c) => boardRanks.includes(rank(c))) || rank(h[0]) === rank(h[1]);
  if (shared && !connects && ["一对", "两对", "三条", "四条"].includes(name))
    made = 0.06 + (kicker - 2) * 0.01;
  if (board.length === 5 && value === evaluateUnchecked(board)) made = 0.05;
  let draw = 0;
  if (board.length < 5) {
    if (h.some((c) => all.filter((x) => suit(x) === suit(c)).length === 4))
      draw = 0.72;
    const ranks = new Set(all.map(rank));
    if (ranks.has(14)) ranks.add(1);
    const outs = new Set<number>();
    for (let i = 1; i <= 10; i++) {
      const gaps = [i, i + 1, i + 2, i + 3, i + 4].filter((v) => !ranks.has(v));
      if (
        gaps.length === 1 &&
        h.some(
          (c) =>
            (rank(c) >= i && rank(c) <= i + 4) || (i === 1 && rank(c) === 14),
        )
      )
        outs.add(gaps[0]);
    }
    draw = Math.max(draw, outs.size >= 2 ? 0.6 : outs.size ? 0.28 : 0);
  }
  return { made, draw };
}
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
// Small samples shrink to the generic model. Reveals are biased towards
// showdown hands, so they can only weakly adjust the behaviour prior.
function tilt(n: number, d: number, base: number, prior = 40) {
  return clamp((n + base * prior) / (d + prior) / base, 0.55, 1.8);
}
const opens: Record<string, number> = {
  "BTN/SB": 0.67,
  BTN: 0.47,
  CO: 0.32,
  HJ: 0.24,
  LJ: 0.2,
  MP: 0.18,
  SB: 0.41,
  BB: 0.24,
};
export function likelihood(model: RangeModel, h: Card[], board: Card[]) {
  const { stats: s, position, bb, seats } = model;
  const q = percentiles.get(strength(h[0], h[1]))!;
  let w = 1;
  const read = model.trait;
  const influence = 25 / (25 + (s?.pre ?? 0));
  const byStreet = new Map<string, ReturnType<typeof features>>();
  for (const a of model.actions) {
    const attack = aggressive(a);
    const pressure =
      (attack ? a.to - a.facing : a.owed) /
      Math.max(1, a.pot + (attack ? a.owed : 0));
    const short = a.effective / bb < 18;
    if (a.street === "Preflop") {
      const open = opens[position] ?? 0.14 + (10 - seats) * 0.009;
      const reraised = a.raises >= 1;
      let width = attack
        ? a.raises >= 2
          ? 0.038
          : reraised
            ? 0.085
            : open
        : a.action === "Check"
          ? 0.24
          : a.raises === 0
            ? 0.48
            : a.raises === 1
              ? position === "BB"
                ? 0.46
                : 0.24
              : 0.105;
      if (s) {
        width *= attack
          ? reraised
            ? tilt(s.three, s.threeChances, 0.085)
            : tilt(s.pfr, s.pre, 0.19)
          : tilt(s.vpip, s.pre, 0.29);
        if (attack && !reraised)
          width *= Math.pow(tilt(s.looseOpens, s.opensShown, 0.18), 0.23);
      }
      width *=
        1 +
        influence *
          (read === "偏紧谨慎"
            ? -0.32
            : read === "激进施压" && attack
              ? 0.34
              : read === "爱抓诈唬" && !attack
                ? 0.28
                : 0);
      if (short && attack) width *= 1.32;
      if (attack && !reraised)
        width *= Math.max(0.78, 1 - 0.035 * Math.max(0, a.opponents - 2));
      if (a.action !== "Check")
        width /=
          1 + 0.25 * Math.max(0, Math.log2(Math.max(0.1, pressure / 1.3)));
      width = clamp(width, 0.022, 0.85);
      const inRange = 1 / (1 + Math.exp((q - width) / (0.018 + width * 0.14)));
      const bluff =
        attack && reraised && suit(h[0]) === suit(h[1]) ? 0.06 : 0.009;
      w *=
        a.action === "Check"
          ? 1 - 0.72 * inRange
          : (bluff + (1 - bluff) * inRange) * (!attack && q < 0.055 ? 0.46 : 1);
      continue;
    }
    const n = a.street === "Flop" ? 3 : a.street === "Turn" ? 4 : 5;
    if (board.length < n) continue;
    if (!byStreet.has(a.street))
      byStreet.set(a.street, features(h, board.slice(0, n)));
    const { made, draw } = byStreet.get(a.street)!;
    const activity =
      (1 +
        influence *
          (read === "激进施压" ? 0.6 : read === "偏紧谨慎" ? -0.35 : 0)) *
      (s
        ? a.cbet
          ? tilt(s.cbet, s.cbetChances, 0.55)
          : tilt(s.attacks, s.post, 0.31)
        : 1);
    const bluff =
      s && n === 5 ? Math.sqrt(tilt(s.riverHigh, s.riverShown, 0.15, 24)) : 1;
    const spr = a.effective / Math.max(1, a.pot);
    const size = clamp(pressure, 0, 2) * (spr < 1 ? 0.65 : 1);
    if (attack) {
      const polar = size + (a.checkRaise ? 0.85 : a.facing > 0 ? 0.55 : 0);
      const air =
        ((a.cbet ? 0.29 : 0.13) * activity * bluff) /
        Math.sqrt(a.opponents || 1);
      w *= clamp(
        air / (1 + size) +
          0.78 * Math.pow(made, 1 + polar * 1.6) +
          0.46 * draw * activity,
        0.018,
        0.98,
      );
    } else if (a.action === "Check") {
      if (read === "强牌慢打") w *= 1 + influence * made * 0.85;
      w *= clamp(1 - activity * (0.12 + 0.52 * made + 0.16 * draw), 0.12, 0.98);
    } else {
      w *=
        clamp(
          0.035 + 0.8 * Math.pow(made, 1 + size) + (0.66 * draw) / (1 + size),
          0.02,
          0.94,
        ) * (made > 0.85 ? 0.67 : 1);
    }
  }
  return Math.max(1e-9, w);
}

// Only unknown cards are drawn. Every known card has already left the deck.
export function distribution(
  deck: Card[],
  known: Card[],
  model: RangeModel,
  board: Card[],
) {
  const draws: Card[][] = [],
    cdf: number[] = [],
    mass = new Float64Array(52),
    pairs = new Float64Array(52 * 52);
  let total = 0;
  function add(cards: Card[]) {
    const w = likelihood(model, [...known, ...cards], board);
    total += w;
    draws.push(cards);
    cdf.push(total);
    for (const c of cards) mass[c] += w;
    if (cards.length === 2) {
      const [x, y] = cards;
      pairs[x * 52 + y] = pairs[y * 52 + x] = w;
    }
  }
  if (known.length === 2) add([]);
  else
    deck.forEach((x, i) => {
      if (known.length) add([x]);
      else for (let j = i + 1; j < deck.length; j++) add([x, deck[j]]);
    });
  return (used: Card[], random: () => number) => {
    // Correct for the mass blocked by previous seats (inclusion-exclusion).
    let free = total;
    for (let i = 0; i < used.length; i++) {
      free -= mass[used[i]];
      for (let j = 0; j < i; j++) free += pairs[used[i] * 52 + used[j]];
    }
    const allowed = (cards: Card[]) => cards.every((c) => !used.includes(c));
    for (let k = 0; k < 20; k++) {
      const r = random() * total;
      let lo = 0,
        hi = cdf.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] > r) hi = mid;
        else lo = mid + 1;
      }
      if (allowed(draws[lo])) return { cards: draws[lo], factor: free / total };
    }
    let r = random() * free;
    for (let i = 0; i < draws.length; i++)
      if (allowed(draws[i])) {
        r -= cdf[i] - (cdf[i - 1] ?? 0);
        if (r <= 0) return { cards: draws[i], factor: free / total };
      }
    throw new Error("手牌范围冲突");
  };
}
