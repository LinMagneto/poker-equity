import {
  cloneGame,
  getPlayer,
  startGame,
  validateKnown,
  type Game,
  type Player,
} from "./game";
import { compact } from "./cards";

export type LayoutChange =
  | { type: "swap"; from: number; to: number }
  | { type: "smallBlind"; seat: number };

export const isSmallBlind = (p: Player) =>
  p.position === "SB" || p.position === "BTN/SB";

function buttonForBlind(game: Game, id: number) {
  const active = game.players
    .filter((p) => p.initial > 0)
    .map((p) => p.id)
    .sort((a, b) => a - b);
  const index = active.indexOf(id);
  if (index < 0) throw Error("离桌玩家不能担任小盲");
  return active.length === 2
    ? id
    : active[(index + active.length - 1) % active.length];
}

// Only two unplayed non-blind seats can exchange occupants without changing any bets.
function canKeepAction(g: Game, edit: LayoutChange) {
  if (edit.type !== "swap" || g.stage !== "Preflop") return false;
  return [edit.from, edit.to].every((id) => {
    const p = getPlayer(g, id);
    return (
      !p.out &&
      !p.folded &&
      p.stack > 0 &&
      p.street === 0 &&
      p.actedAt === null &&
      p.committed === g.config.ante
    );
  });
}
export function requiresRestart(g: Game, edit: LayoutChange) {
  return (
    !canKeepAction(g, edit) &&
    (g.events.some((e) => e.decision) || compact(g.board).length > 0)
  );
}

export function changeLayout(
  g: Game,
  edit: LayoutChange,
  allowRestart = false,
): Game {
  if (g.stage === "Hand Complete") throw Error("已结算，请在下一局调整座位");
  const swap = edit.type === "swap";
  if (swap) {
    getPlayer(g, edit.from);
    getPlayer(g, edit.to);
    if (edit.from === edit.to) return g;
  } else if (isSmallBlind(getPlayer(g, edit.seat))) return g;
  if (!allowRestart && requiresRestart(g, edit))
    throw Error("请先确认重新记录本局行动");

  // IDs identify fixed seats. The occupant, cards, profile and Hero flag move together.
  const other = (id: number) =>
    !swap ? id : id === edit.from ? edit.to : id === edit.to ? edit.from : id;
  const config = {
    ...g.config,
    bottomSeat: g.config.bottomSeat ?? g.config.heroId,
    button: swap ? g.button : buttonForBlind(g, edit.seat),
    heroId: other(g.config.heroId),
    players: g.players.map(({ id }) => {
      const p = getPlayer(g, other(id));
      return { id, name: p.name, profileId: p.profileId, stack: p.initial };
    }),
  };
  const description = swap
    ? `${getPlayer(g, edit.from).name} 与 ${getPlayer(g, edit.to).name} 交换座位`
    : `${getPlayer(g, edit.seat).name} 设为小盲`;
  if (swap && canKeepAction(g, edit) && g.events.some((e) => e.decision)) {
    const next = cloneGame(g);
    next.config = config;
    next.players = next.players.map(({ id, position }) => ({
      ...getPlayer(next, other(id)),
      id,
      position,
    }));
    next.events.push({ stage: next.stage, at: Date.now(), description });
    next.equities = {};
    return next;
  }
  // Start from corrected opening balances so antes and blinds are charged exactly once.
  const next = startGame(config, g.number);
  next.id = g.id;
  next.started = g.started;
  next.layoutRevision = (g.layoutRevision ?? 0) + 1;
  next.dead = [...g.dead];
  for (const seat of next.players) {
    const p = getPlayer(g, other(seat.id));
    seat.hole = [...p.hole];
    seat.handNote = p.handNote;
  }
  validateKnown(next);
  next.config.button = next.button;
  next.events.push({ stage: next.stage, at: Date.now(), description });
  return next;
}
