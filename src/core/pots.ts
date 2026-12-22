export interface Contribution {
  id: number;
  committed: number;
  folded: boolean;
}
export interface Pot {
  amount: number;
  eligible: number[];
}
export function calculatePots(players: Contribution[]): Pot[] {
  const levels = [
    ...new Set(players.map((p) => p.committed).filter((n) => n > 0)),
  ].sort((a, b) => a - b);
  let previous = 0;
  const pots: Pot[] = [];
  for (const level of levels) {
    const contributors = players.filter((p) => p.committed >= level);
    const amount = (level - previous) * contributors.length;
    const eligible = contributors.filter((p) => !p.folded).map((p) => p.id);
    const last = pots.at(-1);
    if (last && last.eligible.join(",") === eligible.join(","))
      last.amount += amount;
    else pots.push({ amount, eligible });
    previous = level;
  }
  return pots;
}
export function uncalled(
  players: { id: number; street: number; folded: boolean }[],
) {
  const sorted = [...players].sort((a, b) => b.street - a.street);
  const first = sorted[0],
    second = sorted[1];
  return first && !first.folded && first.street > (second?.street ?? 0)
    ? { id: first.id, amount: first.street - (second?.street ?? 0) }
    : null;
}
