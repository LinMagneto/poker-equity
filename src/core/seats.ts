const LABELS: Record<number, string[]> = {
  2: ["BTN/SB", "BB"],
  3: ["BTN", "SB", "BB"],
  4: ["BTN", "SB", "BB", "CO"],
  5: ["BTN", "SB", "BB", "UTG", "CO"],
  6: ["BTN", "SB", "BB", "UTG", "HJ", "CO"],
  7: ["BTN", "SB", "BB", "UTG", "LJ", "HJ", "CO"],
  8: ["BTN", "SB", "BB", "UTG", "MP", "LJ", "HJ", "CO"],
  9: ["BTN", "SB", "BB", "UTG", "UTG+1", "MP", "LJ", "HJ", "CO"],
  10: ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "MP", "LJ", "HJ", "CO"],
};
export function nextSeat(ids: number[], seat: number) {
  return ids.find((id) => id > seat) ?? ids[0];
}
export function orderFrom(ids: number[], start: number) {
  const index = ids.indexOf(start);
  if (index < 0) throw new Error("无效座位");
  return [...ids.slice(index), ...ids.slice(0, index)];
}
export function positions(
  ids: number[],
  button: number,
): Record<number, string> {
  return Object.fromEntries(
    orderFrom(ids, button).map((id, i) => [id, LABELS[ids.length][i]]),
  );
}
