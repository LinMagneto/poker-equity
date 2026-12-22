import { DECK, type Card, validateCards } from "./cards";
import { evaluateUnchecked } from "./evaluator";

export interface EquityInput {
  hero: Card[];
  board: Card[];
  opponents: Card[][];
  dead: Card[];
  iterations: number;
}
export interface EquityResult {
  win: number;
  tie: number;
  lose: number;
  equity: number;
  samples: number;
  exact: boolean;
  ms: number;
  error: number;
  subsetEquities?: number[];
}
const EXACT_LIMIT = 50000;
function combinations(n: number, k: number) {
  let value = 1;
  for (let i = 1; i <= k; i++) value = (value * (n - i + 1)) / i;
  return Math.round(value);
}
export function calculateEquity(
  input: EquityInput,
  random = Math.random,
): EquityResult {
  const started = performance.now();
  const { hero, board, opponents, dead, iterations } = input;
  if (
    hero.length !== 2 ||
    board.length > 5 ||
    opponents.length < 1 ||
    opponents.length > 9 ||
    opponents.some((h) => h.length > 2) ||
    !Number.isInteger(iterations) ||
    iterations < 1
  )
    throw new Error("胜率计算参数不完整");
  const known = [...hero, ...board, ...opponents.flat(), ...dead];
  validateCards(known);
  const deck = DECK.filter((c) => !known.includes(c));
  const groups = [...opponents.map((h) => 2 - h.length), 5 - board.length];
  const required = groups.reduce((a, b) => a + b, 0);
  if (deck.length < required) throw new Error("剩余牌不足");
  let states = 1,
    remaining = deck.length;
  for (const size of groups) {
    states *= combinations(remaining, size);
    remaining -= size;
    if (states > EXACT_LIMIT) break;
  }
  const exact = states <= EXACT_LIMIT;
  let wins = 0,
    ties = 0,
    losses = 0,
    shares = 0,
    squares = 0,
    samples = 0;
  const outcomes = new Map<number, number>();
  const groupCount = 1 << opponents.length;
  const tally = (draws: Card[][]) => {
    const completeBoard = [...board, ...draws[opponents.length]];
    const heroScore = evaluateUnchecked([...hero, ...completeBoard]);
    let tied = 1,
      betterMask = 0,
      tieMask = 0;
    for (let i = 0; i < opponents.length; i++) {
      const value = evaluateUnchecked([
        ...opponents[i],
        ...draws[i],
        ...completeBoard,
      ]);
      if (value > heroScore) betterMask |= 1 << i;
      if (value === heroScore) {
        tied++;
        tieMask |= 1 << i;
      }
    }
    const outcome = betterMask * groupCount + tieMask;
    outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    const lost = betterMask !== 0;
    const share = lost ? 0 : 1 / tied;
    if (lost) losses++;
    else if (tied > 1) ties++;
    else wins++;
    shares += share;
    squares += share * share;
    samples++;
  };
  if (exact) {
    const draws: Card[][] = [];
    function visit(group: number, available: Card[]) {
      if (group === groups.length) {
        tally(draws);
        return;
      }
      const count = groups[group],
        chosen: Card[] = [];
      function choose(start: number) {
        if (chosen.length === count) {
          draws[group] = [...chosen];
          visit(
            group + 1,
            available.filter((c) => !chosen.includes(c)),
          );
          return;
        }
        for (
          let i = start;
          i <= available.length - (count - chosen.length);
          i++
        ) {
          chosen.push(available[i]);
          choose(i + 1);
          chosen.pop();
        }
      }
      choose(0);
    }
    visit(0, deck);
  } else {
    const pool = [...deck];
    for (let i = 0; i < iterations; i++) {
      for (let j = 0; j < required; j++) {
        const k = j + Math.floor(random() * (pool.length - j));
        [pool[j], pool[k]] = [pool[k], pool[j]];
      }
      let index = 0;
      tally(
        groups.map((n) => {
          const cards = pool.slice(index, index + n);
          index += n;
          return cards;
        }),
      );
    }
  }
  const equity = shares / samples;
  // Equity against every subset of available opponents is independent of chip amounts.
  // Derive all subset shares from the outcome histogram without resampling.
  const popcount = new Uint8Array(groupCount);
  for (let mask = 1; mask < groupCount; mask++)
    popcount[mask] = popcount[mask >> 1] + (mask & 1);
  const subsetEquities = Array<number>(groupCount).fill(0);
  for (const [outcome, count] of outcomes) {
    const better = Math.floor(outcome / groupCount),
      tied = outcome % groupCount;
    const allowed = (groupCount - 1) ^ better;
    for (let mask = allowed; ; mask = (mask - 1) & allowed) {
      subsetEquities[mask] += count / (1 + popcount[mask & tied]);
      if (mask === 0) break;
    }
  }
  for (let mask = 0; mask < groupCount; mask++) subsetEquities[mask] /= samples;
  return {
    subsetEquities,
    win: wins / samples,
    tie: ties / samples,
    lose: losses / samples,
    equity,
    samples,
    exact,
    ms: performance.now() - started,
    error: exact
      ? 0
      : 1.96 *
        Math.sqrt(Math.max(0, squares / samples - equity ** 2) / samples),
  };
}
