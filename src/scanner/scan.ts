import { compact, type Card } from "../core/cards";
export type Slots = (Card | null)[];
export type Hand = { hero: Slots; board: Slots };
export type Target = keyof Hand;
export const emptyHand = (): Hand => ({
  hero: [null, null],
  board: Array(5).fill(null),
});
export function targetSize(hand: Hand, target: Target) {
  if (target === "hero") return 2;
  return Math.min(5, Math.max(3, compact(hand.board).length + 1));
}
export type Readout = {
  hint: string;
  next?: Hand;
  partial?: Hand;
  skip?: Hand;
};
export function readScan(hand: Hand, target: Target, cards: Slots): Readout {
  const expected = targetSize(hand, target);
  const label = target === "hero" ? "手牌" : "公共牌";
  const seen = compact(cards);
  if (cards.length < expected || cards.length > (target === "hero" ? 2 : 5))
    return {
      hint: "请完整框住 " + expected + " 张" + label + "，牌与牌之间留缝",
    };
  const prior = compact(hand[target]);
  const other = compact(target === "hero" ? hand.board : hand.hero);
  if (new Set(seen).size !== seen.length || seen.some((c) => other.includes(c)))
    return { hint: "识别到重复牌，请调整角度或手动选牌" };
  if (prior.some((c) => !seen.includes(c)))
    return { hint: "与已录入的" + label + "不符，请拍全或点牌修改" };
  // Keep confirmed cards in their original slots, even after reordering.
  const fresh = cards.filter((c) => c === null || !prior.includes(c));
  const next = {
    ...hand,
    [target]: hand[target].map((c) => c ?? fresh.shift() ?? null),
  };
  if (seen.length !== cards.length) {
    return {
      hint: "有牌角没读清，请调整光线或点牌补录",
      partial: seen.length > prior.length ? next : undefined,
    };
  }
  if (cards.length !== expected)
    return {
      hint: "检测到 " + cards.length + " 张公共牌，可直接跳到当前牌面",
      skip: next,
    };
  return { hint: "请保持稳定", next };
}
export function stableFrames() {
  let previous = "",
    count = 0;
  return (cards: Slots, valid: boolean) => {
    const key = cards.join(",");
    count = valid ? (previous === key ? count + 1 : 1) : 0;
    previous = key;
    return count >= 3;
  };
}
