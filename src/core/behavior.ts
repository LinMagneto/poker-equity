import type { Game, Street } from "./game";
import { aggressive, decisions } from "./profiles";

export const traits = [
  "容易弃牌",
  "爱抓诈唬",
  "激进施压",
  "强牌慢打",
  "偏紧谨慎",
] as const;
export type Trait = (typeof traits)[number];
export type Read = { id: number; trait: Trait };
export type Context = {
  street: Street;
  position: string;
  price: number;
  raised: boolean;
  jam: boolean;
  checked: boolean;
  canRaise: boolean;
};
export const bucket = (price: number) =>
  price <= 0.34 ? "小注" : price <= 0.75 ? "中注" : "大注";
const counts = () => ({ n: 0, fold: 0, raise: 0 });
type Counts = ReturnType<typeof counts>;
export const newBehavior = () => ({
  total: counts(),
  recent: [] as Counts[],
  by: new Map<string, Counts>(),
  bets: counts(),
  river: counts(),
  prediction: { n: 0, hits: 0, loss: 0, expectedFold: 0, fold: 0 },
});
export type Behavior = ReturnType<typeof newBehavior>;
export const combine = (rows: Counts[]) =>
  rows.reduce(
    (a, b) => ({
      n: a.n + b.n,
      fold: a.fold + b.fold,
      raise: a.raise + b.raise,
    }),
    counts(),
  );
export function shift(b: Behavior) {
  const r = combine(b.recent),
    old = b.total.n - r.n;
  if (r.n < 5 || old < 8) return 0;
  return r.fold / r.n - (b.total.fold - r.fold) / old;
}
export function tendency(b: Behavior) {
  const diff = shift(b);
  return Math.abs(diff) < 0.12
    ? ""
    : `近 20 局面对下注，弃牌率较此前${diff > 0 ? "上升" : "下降"} ${Math.round(Math.abs(diff) * 100)} 个百分点`;
}
function keys(c: Context) {
  return [
    c.street,
    bucket(c.price),
    "位置 " + c.position,
    c.street + bucket(c.price),
    ...(c.raised ? ["面对加注"] : []),
    ...(c.jam ? ["面对全下"] : []),
    ...(c.checked && c.canRaise ? ["过牌后可加注"] : []),
  ];
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n));
// Estimate a response before conditioning on any specific private cards.
export function response(c: Context, b?: Behavior, trait?: Trait) {
  const late = ["BTN", "CO", "BTN/SB"].includes(c.position);
  const size = Math.min(2, c.price);
  let fold =
    0.19 +
    size * 0.27 +
    (c.raised ? 0.065 : 0) +
    (c.jam ? 0.035 : 0) -
    (late ? 0.035 : 0) +
    (c.street === "River" ? 0.035 : 0);
  let raise = (late ? 0.14 : 0.11) / (1 + size * 0.55);
  const influence = 24 / (24 + (b?.total.n ?? 0));
  fold +=
    influence *
    (trait === "容易弃牌"
      ? 0.19
      : trait === "爱抓诈唬"
        ? -0.19
        : trait === "偏紧谨慎"
          ? 0.12
          : trait === "激进施压"
            ? -0.09
            : 0);
  raise +=
    influence *
    (trait === "激进施压" ? 0.11 : trait === "强牌慢打" ? -0.055 : 0);
  if (b) {
    const rows = [b.total, ...keys(c).map((k) => b.by.get(k))];
    // Blend overlapping marginal estimates, without adding their denominators together.
    let f = 0,
      r = 0,
      mass = 0;
    for (const row of rows)
      if (row?.n) {
        const weight = row.n / (row.n + 14);
        f += weight * (row.fold / row.n - fold);
        r += weight * (row.raise / row.n - raise);
        mass += weight;
      }
    fold += f / (1 + mass) + 0.18 * shift(b);
    raise += r / (1 + mass);
  }
  fold = clamp(fold, 0.025, 0.95);
  raise = c.canRaise ? clamp(raise, 0.01, 0.98 - fold) : 0;
  return { fold, raise, call: 1 - fold - raise };
}
export function earlier(history: readonly { game: Game }[], g: Game) {
  return history.filter(
    ({ game: h }) =>
      h.id !== g.id &&
      h.stage === "Hand Complete" &&
      h.ended !== undefined &&
      h.ended <= g.started &&
      h.started < g.started,
  );
}
export function learn(history: readonly { game: Game }[]) {
  const all = new Map<string, Behavior>();
  const ordered = history
    .filter((h) => h.game.stage === "Hand Complete")
    .sort((a, b) => a.game.started - b.game.started);
  for (const { game: g } of ordered) {
    const checked = new Set<number>();
    let street = "",
      attacks = 0,
      jam = false;
    const hand = new Map<
      number,
      { b: Behavior; position: string; recent: Counts }
    >();
    for (const p of g.players) {
      if (p.out || !p.profileId) continue;
      const b = all.get(p.profileId) ?? newBehavior();
      all.set(p.profileId, b);
      hand.set(p.id, { b, position: p.position, recent: counts() });
    }
    const updates: (() => void)[] = [];
    for (const a of decisions(g)) {
      if (street !== a.street) {
        street = a.street;
        attacks = 0;
        jam = false;
        checked.clear();
      }
      const h = hand.get(a.id);
      const attack = aggressive(a);
      if (h) {
        const { b, position, recent } = h;
        if (a.owed > 0 && attacks > 0) {
          const c = {
            street: a.street,
            position,
            price: a.owed / Math.max(1, a.pot - a.owed),
            raised: attacks > (a.street === "Preflop" ? 0 : 1),
            jam,
            checked: checked.has(a.id),
            canRaise: a.canRaise,
          };
          const pred = response(c, b);
          const result = attack
            ? "raise"
            : a.action === "Fold"
              ? "fold"
              : "call";
          const score = b.prediction;
          score.n++;
          score.expectedFold += pred.fold;
          score.fold += Number(result === "fold");
          score.hits += Number(
            pred[result] === Math.max(pred.fold, pred.call, pred.raise),
          );
          score.loss += (pred.fold - Number(result === "fold")) ** 2;
          updates.push(() => {
            const groups = keys(c).map((k) => {
              const row = b.by.get(k) ?? counts();
              b.by.set(k, row);
              return row;
            });
            for (const row of [b.total, recent, ...groups]) {
              row.n++;
              if (attack) row.raise++;
              if (result === "fold") row.fold++;
            }
          });
        }
        if (a.street !== "Preflop" && !a.owed && a.canRaise) {
          b.bets.n++;
          if (attack) b.bets.raise++;
        }
        if (a.street === "River" && a.canRaise) {
          b.river.n++;
          if (attack && a.to - a.facing >= 0.75 * (a.pot + a.owed))
            b.river.raise++;
        }
      }
      if (a.action === "Check") checked.add(a.id);
      if (attack) {
        attacks++;
        jam = a.jam || a.action === "All-in";
      }
    }
    for (const update of updates) update();
    for (const { b, recent } of hand.values()) {
      b.recent.push(recent);
      if (b.recent.length > 20) b.recent.shift();
    }
  }
  return all;
}
