import { compact } from "./cards";
import type { EquityInput, EquityResult } from "./equity";
import { getPlayer, type Game, type Street } from "./game";
import type { Pot } from "./pots";

export function equityInputForGame(
  game: Game,
  iterations: number,
): EquityInput | null {
  const hero = getPlayer(game, game.config.heroId),
    active = game.players.filter(
      (p) => p.id !== hero.id && !p.folded && !p.out,
    );
  if (
    hero.folded ||
    hero.out ||
    compact(hero.hole).length !== 2 ||
    !active.length ||
    game.stage === "Hand Complete"
  )
    return null;
  return {
    hero: compact(hero.hole),
    board: compact(game.board),
    opponents: active.map((p) => compact(p.hole)),
    dead: [
      ...game.dead,
      ...game.players
        .filter((p) => p.id !== hero.id && (p.folded || p.out))
        .flatMap((p) => compact(p.hole)),
    ],
    iterations,
  };
}
export function equityStreet(input: EquityInput): Street | null {
  const n = input.board.length;
  return n === 0
    ? "Preflop"
    : n === 3
      ? "Flop"
      : n === 4
        ? "Turn"
        : n === 5
          ? "River"
          : null;
}
export function potEquity(
  game: Game,
  pot: Pot,
  result: EquityResult,
): number | null {
  if (!pot.eligible.includes(game.config.heroId)) return null;
  const opponents = game.players.filter(
    (p) => p.id !== game.config.heroId && !p.folded && !p.out,
  );
  const mask = opponents.reduce(
    (bits, p, i) => (pot.eligible.includes(p.id) ? bits | (1 << i) : bits),
    0,
  );
  return result.subsetEquities?.[mask] ?? null;
}
