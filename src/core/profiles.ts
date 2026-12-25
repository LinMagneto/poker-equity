import { compact } from "./cards";
import { evaluate, handName } from "./evaluator";
import type { Decision, Game } from "./game";

export interface Profile {
  id: string;
  name: string;
  note: string;
  archived?: boolean;
  trait?: import("./behavior").Trait;
}
export const decisions = (g: Game) =>
  g.events.flatMap((e) => (e.decision ? [e.decision] : []));
export const aggressive = (a: Decision) => a.to > a.facing && a.amount > 0;
export const emptyStats = () => ({
  hands: 0,
  net: 0,
  won: 0,
  pre: 0,
  vpip: 0,
  pfr: 0,
  threeChances: 0,
  three: 0,
  cbetChances: 0,
  cbet: 0,
  post: 0,
  attacks: 0,
  shown: 0,
  riverShown: 0,
  riverHigh: 0,
  opensShown: 0,
  looseOpens: 0,
  showdowns: 0,
  unshown: 0,
});
export type Stats = ReturnType<typeof emptyStats>;
export function collectStats(
  history: readonly { game: Game }[],
  exclude?: string,
) {
  const result = new Map<string, Stats>();
  for (const { game: g } of history) {
    if (g.stage !== "Hand Complete" || g.id === exclude) continue;
    const actions = decisions(g);
    const pre = actions.filter((a) => a.street === "Preflop");
    const raisers = pre.filter(aggressive);
    const showdown = g.players.filter((p) => !p.folded && !p.out).length > 1;
    for (const p of g.players) {
      if (!p.profileId || p.out) continue;
      const s = result.get(p.profileId) ?? emptyStats();
      result.set(p.profileId, s);
      const own = (a: Decision) => a.id === p.id;
      s.hands++;
      s.net += p.stack - p.initial;
      if (g.awards.some((a) => a.winners.includes(p.id))) s.won++;
      const hole = compact(p.hole);
      if (hole.length === 2) s.shown++;
      if (showdown && !p.folded) {
        s.showdowns++;
        if (hole.length < 2) s.unshown++;
      }
      if (pre.some(own)) {
        s.pre++;
        if (pre.some((a) => own(a) && a.amount > 0)) s.vpip++;
        if (raisers.some(own)) s.pfr++;
      }
      let raises = 0;
      for (const a of pre) {
        if (raises === 1 && own(a) && a.canRaise) {
          s.threeChances++;
          if (aggressive(a)) s.three++;
          break;
        }
        if (aggressive(a)) raises++;
      }
      if (raisers[0]?.id === p.id && hole.length === 2) {
        s.opensShown++;
        const ranks = hole.map((c) => (c % 13) + 2);
        if (
          ranks[0] !== ranks[1] &&
          Math.min(...ranks) < 10 &&
          Math.max(...ranks) < 14
        )
          s.looseOpens++;
      }
      const post = actions.filter((a) => own(a) && a.street !== "Preflop");
      const flop = post.find((a) => a.street === "Flop");
      if (raisers.at(-1)?.id === p.id && flop?.facing === 0 && flop.canRaise) {
        s.cbetChances++;
        if (aggressive(flop)) s.cbet++;
      }
      s.post += post.length;
      s.attacks += post.filter(aggressive).length;
      if (
        hole.length === 2 &&
        compact(g.board).length === 5 &&
        post.some((a) => a.street === "River" && aggressive(a))
      ) {
        s.riverShown++;
        if (handName(evaluate([...hole, ...compact(g.board)])) === "高牌")
          s.riverHigh++;
      }
    }
  }
  return result;
}
export function style(s: Stats) {
  if (s.pre < 15) return "样本积累中";
  const loose = s.vpip / s.pre;
  return (
    (loose >= 0.36 ? "偏松" : loose < 0.22 ? "偏紧" : "适中") +
    " · " +
    (s.pfr / Math.max(1, s.vpip) >= 0.6 ? "主动" : "偏跟注")
  );
}
