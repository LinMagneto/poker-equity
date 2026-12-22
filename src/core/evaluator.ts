import { type Card, rank, suit, validateCards } from "./cards";

export const HAND_NAMES = [
  "高牌",
  "一对",
  "两对",
  "三条",
  "顺子",
  "同花",
  "葫芦",
  "四条",
  "同花顺",
  "皇家同花顺",
];
const SCALE = 15 ** 5;
function score(category: number, ranks: number[]) {
  let value = category;
  for (let i = 0; i < 5; i++) value = value * 15 + (ranks[i] ?? 0);
  return value;
}
function straight(ranks: number[]) {
  const mask = ranks.reduce((bits, r) => bits | (1 << r), 0);
  const bits = mask | (mask & (1 << 14) ? 2 : 0);
  for (let high = 14; high >= 5; high--) {
    if ((bits & (31 << (high - 4))) === 31 << (high - 4)) return high;
  }
  return 0;
}
/** Direct evaluation for 5–7 distinct cards. Higher scores always win. */
export function evaluateUnchecked(cards: readonly Card[]): number {
  const counts = new Uint8Array(15);
  const suits: number[][] = [[], [], [], []];
  for (const card of cards) {
    const r = rank(card);
    counts[r]++;
    suits[suit(card)].push(r);
  }
  const distinct: number[] = [],
    pairs: number[] = [],
    trips: number[] = [],
    quads: number[] = [];
  for (let r = 14; r >= 2; r--) {
    if (counts[r]) distinct.push(r);
    if (counts[r] >= 2) pairs.push(r);
    if (counts[r] >= 3) trips.push(r);
    if (counts[r] === 4) quads.push(r);
  }
  const flush = suits.find((s) => s.length >= 5);
  if (flush) {
    const high = straight(flush);
    if (high) return score(high === 14 ? 9 : 8, [high]);
  }
  if (quads.length)
    return score(7, [quads[0], distinct.find((r) => r !== quads[0])!]);
  if (trips.length) {
    const pair = pairs.find((r) => r !== trips[0]);
    if (pair) return score(6, [trips[0], pair]);
  }
  if (flush) return score(5, flush.sort((a, b) => b - a).slice(0, 5));
  const high = straight(distinct);
  if (high) return score(4, [high]);
  if (trips.length)
    return score(3, [
      trips[0],
      ...distinct.filter((r) => r !== trips[0]).slice(0, 2),
    ]);
  if (pairs.length >= 2)
    return score(2, [
      pairs[0],
      pairs[1],
      distinct.find((r) => r !== pairs[0] && r !== pairs[1])!,
    ]);
  if (pairs.length)
    return score(1, [
      pairs[0],
      ...distinct.filter((r) => r !== pairs[0]).slice(0, 3),
    ]);
  return score(0, distinct.slice(0, 5));
}
export function evaluate(cards: readonly Card[]) {
  if (cards.length < 5 || cards.length > 7)
    throw new Error("评估需要 5–7 张牌");
  validateCards(cards);
  return evaluateUnchecked(cards);
}
export const handName = (value: number) =>
  HAND_NAMES[Math.floor(value / SCALE)];
