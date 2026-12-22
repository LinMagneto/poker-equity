export type Card = number;
export const RANKS = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
] as const;
export const SUITS = ["♠", "♥", "♣", "♦"] as const;
export const DECK: Card[] = Array.from({ length: 52 }, (_, i) => i);
export const rank = (card: Card) => (card % 13) + 2;
export const suit = (card: Card) => Math.floor(card / 13);
export const cardLabel = (card: Card) => RANKS[card % 13] + SUITS[suit(card)];
export function validateCards(cards: readonly Card[]) {
  if (cards.some((c) => !Number.isInteger(c) || c < 0 || c > 51))
    throw new Error("存在无效扑克牌");
  if (new Set(cards).size !== cards.length) throw new Error("扑克牌不能重复");
}
export const compact = (cards: readonly (Card | null)[]): Card[] =>
  cards.filter((c): c is Card => c !== null);
export function parseCard(value: string): Card {
  const match = /^(10|[2-9TJQKA])([shcd])$/i.exec(value);
  if (!match) throw new Error("无效牌面");
  const r = match[1].toUpperCase().replace("T", "10");
  return (
    "shcd".indexOf(match[2].toLowerCase()) * 13 +
    RANKS.indexOf(r as (typeof RANKS)[number])
  );
}
