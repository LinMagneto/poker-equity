import { advise, prepare, type Advice } from "./advisor";
import { legalActions, type Game } from "./game";
export type Entry = { game: Game; frames: Game[] };
export type Review = { frame: number; advice: Advice };
export function review(entry: Entry, history: readonly { game: Game }[]) {
  const rows: Review[] = [];
  let skipped = 0;
  let prior: ReturnType<typeof prepare> | undefined;
  for (let i = 0; i < entry.frames.length - 1; i++) {
    const game = entry.frames[i],
      next = entry.frames[i + 1];
    if (game.actor !== game.config.heroId || !legalActions(game)) continue;
    const actual = next.events[game.events.length]?.decision;
    if (!actual || actual.id !== game.actor) continue;
    if (
      game.players
        .find((p) => p.id === game.actor)
        ?.hole.some((c) => c === null)
    ) {
      skipped++;
      continue;
    }
    // Only use the action for comparison. Never take other data from the next snapshot.
    prior ??= prepare(game, history, []);
    rows.push({
      frame: i,
      advice: advise({ ...prior, game, actual, reads: actual.reads ?? [] }),
    });
  }
  const gap = rows.reduce(
    (s, r) => s + r.advice.ranked[0].ev - r.advice.actual!.ev,
    0,
  );
  return { rows, skipped, gap };
}
export type Report = ReturnType<typeof review>;
