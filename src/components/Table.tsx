import { type CSSProperties, useEffect, useState, useMemo } from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  Move,
  ChevronDown,
  ChevronUp,
  Coins,
  Redo2,
  Undo2,
  Settings2,
  X,
  Trophy,
  Info,
} from "lucide-react";
import {
  type Game,
  type Action,
  type Player,
  ACTION_ZH,
  BOARD_COUNT,
  STAGE_ZH,
  act,
  legalActions,
  getPlayer,
  potTotal,
  setHole,
  bindProfile,
  notePlayer,
  setBoard,
  setDead,
  heroMetrics,
  correctStack,
  settle,
} from "../core/game";
import {
  changeLayout,
  isSmallBlind,
  requiresRestart,
  type LayoutChange,
} from "../core/layout";
import { useSeatDrag } from "./useSeatDrag";
import { type Card, compact } from "../core/cards";
import { calculatePots } from "../core/pots";
import { CardSlots, PlayingCard } from "./Cards";
import { EquityPanel, useEquity } from "./Equity";
import { Advisor } from "./Advisor";
import { readsFor } from "../core/advisor";
import { earlier } from "../core/behavior";
import { collectStats } from "../core/profiles";
import { modelFor, uniformGrids } from "../core/ranges";
import { AddProfile, PlayerSelect } from "./Profiles";
import { Opponents, RevealList } from "./Prediction";
import { useApp } from "../store/app";
import { equityInputForGame, equityStreet, potEquity } from "../core/analysis";
const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (n: number) => (n * 100).toFixed(1) + "%";
export function TableVisual({
  game,
  onBoard,
  onSeat,
  onSwap,
}: {
  game: Game;
  onBoard?: (c: (Card | null)[]) => void;
  onSeat?: (id: number) => void;
  onSwap?: (from: number, to: number) => void;
}) {
  const all = game.players;
  const bottom = all.findIndex(
    (p) => p.id === (game.config.bottomSeat ?? game.config.heroId),
  );
  const { drag, handlers } = useSeatDrag(onSwap);
  const used = compact([
    ...game.board,
    ...all.flatMap((p) => p.hole),
    ...game.dead,
  ]);
  const boardLength = game.runout ? 5 : BOARD_COUNT[game.stage];
  return (
    <div className={"table-visual seats-" + all.length}>
      <div className="felt">
        <div className="felt-inset" />
        <div className="felt-brand">♠ POKER EQUITY</div>
        <div className="table-center">
          <div className="table-pot-label">
            <Coins size={13} /> 总底池 TOTAL POT
          </div>
          <strong className="table-pot">
            {fmt(
              game.stage === "Hand Complete" ? game.finalPot : potTotal(game),
            )}
          </strong>
          <div className="table-board">
            {onBoard && boardLength > 0 && game.stage !== "Hand Complete" ? (
              <CardSlots
                title="公共牌"
                cards={game.board.slice(0, boardLength)}
                onChange={(c) =>
                  onBoard([...c, ...Array(5 - c.length).fill(null)])
                }
                used={used}
                small
              />
            ) : (
              game.board
                .slice(0, boardLength || 5)
                .map((c, i) => <PlayingCard key={i} card={c} small />)
            )}
            {onBoard &&
              game.stage !== "Hand Complete" &&
              boardLength > 0 &&
              Array.from({ length: 5 - boardLength }, (_, i) => (
                <PlayingCard key={i} card={null} small />
              ))}
          </div>
          <span className="table-street">
            {STAGE_ZH[game.stage]} · {game.stage}
          </span>
        </div>
      </div>
      {all.map((p, i) => {
        const angle = ((i - bottom) * Math.PI * 2) / all.length;
        const style = {
          left: 50 + Math.sin(angle) * 38 + "%",
          top: 50 + Math.cos(angle) * (all.length <= 3 ? 35 : 39) + "%",
        } as CSSProperties;
        const isHero = p.id === game.config.heroId,
          acting = p.id === game.actor;
        return (
          <button
            key={p.id}
            type="button"
            style={style}
            {...handlers(p.id, onSeat)}
            className={
              "seat " +
              (onSwap ? "movable " : "") +
              (p.id === drag?.from ? "lifting " : "") +
              (p.id === drag?.target ? "swap-target " : "") +
              (isHero ? "hero-seat " : "") +
              (acting ? "acting " : "") +
              (p.folded ? "folded " : "") +
              (p.status === "All-in" ? "all-in " : "")
            }
            aria-label={p.name + " " + p.position + " " + ACTION_ZH[p.status]}
          >
            <div className="seat-top">
              <span className="seat-position">{p.position}</span>
              {p.id === game.button && <span className="dealer">D</span>}
              {isHero && <span className="hero-label">HERO</span>}
              {acting && <span className="turn-dot" />}
            </div>
            <div className="seat-name">{p.name}</div>
            <strong className="seat-stack">{fmt(p.stack)}</strong>
            <div className="seat-status">
              <span>{ACTION_ZH[p.status]}</span>
              <span>
                {fmt(p.street)}/{fmt(p.committed)}
              </span>
            </div>
          </button>
        );
      })}
      {drag && (
        <div
          aria-live="polite"
          className="seat-ghost"
          style={{
            left: `clamp(min(30vw,115px), ${drag.x}px, 100vw - min(30vw,115px))`,
            top: Math.max(100, drag.y),
          }}
        >
          <ArrowLeftRight size={15} />
          {drag.target === null
            ? getPlayer(game, drag.from).name
            : "松手交换 · " + getPlayer(game, drag.target).name}
        </div>
      )}
    </div>
  );
}
function SeatSheet({
  player,
  game,
  onLayout,
  onClose,
}: {
  player: Player;
  game: Game;
  onLayout: (edit: LayoutChange) => void;
  onClose: () => void;
}) {
  const change = useApp((s) => s.change);
  const [stack, setStack] = useState(player.stack);
  const [note, setNote] = useState(player.handNote ?? "");
  const used = compact([
    ...game.board,
    ...game.players.flatMap((p) => p.hole),
    ...game.dead,
  ]);
  return (
    <div className="overlay" onClick={onClose}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="玩家详情"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <div>
            <p className="eyebrow">
              {player.position} · {ACTION_ZH[player.status]}
            </p>
            <h2>{player.name}</h2>
          </div>
          <button className="icon-button" aria-label="关闭" onClick={onClose}>
            <X />
          </button>
        </div>
        {game.stage !== "Hand Complete" && (
          <div className="seat-tools">
            {isSmallBlind(player) ? (
              <label className="seat-tool selected">
                <Coins size={16} />
                当前小盲 · 转移
                <select
                  aria-label="转移小盲"
                  value=""
                  onChange={(e) => {
                    if (e.target.value)
                      onLayout({
                        type: "smallBlind",
                        seat: Number(e.target.value),
                      });
                  }}
                >
                  <option value="" disabled>
                    选择新小盲
                  </option>
                  {game.players
                    .filter((p) => p.id !== player.id && p.initial > 0)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.position}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <button
                className="seat-tool"
                disabled={!player.initial}
                onClick={() =>
                  onLayout({ type: "smallBlind", seat: player.id })
                }
              >
                <Coins size={16} />
                {player.initial ? "设为小盲" : "离桌不可设盲"}
              </button>
            )}
            <label className="seat-tool">
              <ArrowLeftRight size={16} />
              交换座位
              <select
                aria-label="交换座位"
                value=""
                onChange={(e) => {
                  if (e.target.value)
                    onLayout({
                      type: "swap",
                      from: player.id,
                      to: Number(e.target.value),
                    });
                }}
              >
                <option value="" disabled>
                  选择交换玩家
                </option>
                {game.players
                  .filter((p) => p.id !== player.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.position}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}
        {game.stage !== "Hand Complete" && (
          <div className="profile-fields">
            <label>
              固定玩家
              <PlayerSelect
                value={player.profileId}
                label="绑定固定玩家"
                taken={game.players.map((p) => p.profileId)}
                onChange={(profile) =>
                  change((g) => bindProfile(g, player.id, profile))
                }
              />
            </label>
            {!player.profileId && (
              <AddProfile
                onAdd={(profile) =>
                  change((g) => bindProfile(g, player.id, profile))
                }
              />
            )}
            <p className="note">绑定将覆盖本局该座位的全部行动。</p>
          </div>
        )}
        {player.profileId && (
          <div className="profile-fields">
            <label>
              本局观察
              <textarea
                placeholder="如，转牌过牌再加注，河牌未亮牌"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button
              className="secondary"
              disabled={(player.handNote ?? "") === note.trim()}
              onClick={() =>
                change((g) => notePlayer(g, player.id, note.trim()))
              }
            >
              保存本局观察
            </button>
          </div>
        )}
        <div className="metric-grid">
          <div>
            <span>剩余筹码</span>
            <strong>{fmt(player.stack)}</strong>
          </div>
          <div>
            <span>本轮 / 累计投入</span>
            <strong>
              {fmt(player.street)} / {fmt(player.committed)}
            </strong>
          </div>
        </div>
        <div className="section-head mt-4">
          <h2>已知手牌</h2>
        </div>
        {game.stage === "Hand Complete" ? (
          <div className="card-row">
            {player.hole.map((c, i) => (
              <PlayingCard card={c} key={i} />
            ))}
          </div>
        ) : (
          <CardSlots
            title="已知手牌"
            cards={player.hole}
            used={used}
            onChange={(c) => change((g) => setHole(g, player.id, c))}
          />
        )}
        {game.stage !== "Hand Complete" && !player.out && (
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              change((g) => correctStack(g, player.id, stack));
            }}
          >
            <label>
              手动纠正剩余筹码
              <input
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={stack}
                onChange={(e) => setStack(+e.target.value)}
              />
            </label>
            <button type="submit" className="secondary wide mt-2">
              保存修正
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
function Betting({ game }: { game: Game }) {
  const change = useApp((s) => s.change);
  const legal = legalActions(game);
  const [custom, setCustom] = useState("");
  const [by, setBy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    setCustom("");
  }, [
    game.actor,
    game.currentBet,
    game.players.find((p) => p.id === game.actor)?.name,
  ]);
  if (!legal) return null;
  const player = getPlayer(game, legal.id);
  const doAct = (a: Action, to?: number) =>
    change((g) => {
      const next = act(g, player.id, a, to);
      if (player.id === g.config.heroId) {
        const d = next.events[g.events.length].decision!;
        d.reads = readsFor(g, useApp.getState().profiles);
      }
      return next;
    });
  const betAction = game.currentBet === 0 ? "Bet" : "Raise";
  const target =
    custom === "" ? legal.minTo : Number(custom) + (by ? game.currentBet : 0);
  const valid =
    Number.isSafeInteger(target) &&
    legal.canRaise &&
    target > game.currentBet &&
    target <= legal.maxTo &&
    (target >= legal.minTo || target === legal.maxTo);
  const presets = [
    ["⅓ Pot", 1 / 3],
    ["½ Pot", 0.5],
    ["⅔ Pot", 2 / 3],
    ["¾ Pot", 0.75],
    ["Pot", 1],
  ] as const;
  const potPreset = (fraction: number) =>
    game.currentBet + Math.round((potTotal(game) + legal.call) * fraction);
  const usePreset = (to: number) => {
    const capped = Math.min(legal.maxTo, Math.max(legal.minTo, to));
    setCustom(String(capped - (by ? game.currentBet : 0)));
  };
  return (
    <section className="panel betting-panel">
      <div className="section-head">
        <div className="actor-name">
          <span className="turn-dot" />
          <h2>
            {player.name} <small>{player.position}</small>
          </h2>
        </div>
        <span className="badge accent">行动中</span>
      </div>
      <div className="bet-info">
        <span>
          最高下注 <strong>{fmt(game.currentBet)}</strong>
        </span>
        <span>
          跟注 <strong>{fmt(legal.call)}</strong>
        </span>
        <span>
          最小加注至 <strong>{fmt(legal.minTo)}</strong>
        </span>
      </div>
      {legal.id === game.config.heroId &&
        (player.hole.includes(null) ? (
          <p className="coach">录入两张手牌后查看行动建议</p>
        ) : (
          <Advisor game={game} fill={usePreset} />
        ))}
      <div className="actions">
        <button className="action fold" onClick={() => doAct("Fold")}>
          弃牌 <small>Fold</small>
        </button>
        <button
          className="action check"
          onClick={() => doAct(legal.check ? "Check" : "Call")}
        >
          {legal.check ? "过牌" : "跟注 " + fmt(legal.call)}
          <small>{legal.check ? "Check" : "Call"}</small>
        </button>
        <button
          className="action allin"
          disabled={!legal.allIn}
          onClick={() => doAct("All-in")}
        >
          全下 <small>All-in</small>
        </button>
      </div>
      {legal.canRaise && (
        <>
          <div className="raise-row">
            <div className="raise-input">
              <button
                onClick={() => {
                  setBy(!by);
                  setCustom(
                    String(Math.max(0, target - (!by ? game.currentBet : 0))),
                  );
                }}
              >
                {by ? "Raise By" : "Raise To"} <ChevronDown size={13} />
              </button>
              <input
                aria-label="自定义加注金额"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={custom}
                placeholder={String(legal.minTo - (by ? game.currentBet : 0))}
                onChange={(e) => setCustom(e.target.value)}
              />
            </div>
            <button
              className="primary"
              disabled={!valid}
              onClick={() => doAct(betAction, target)}
            >
              {betAction === "Bet" ? "下注" : "加注"} {valid ? fmt(target) : ""}
              <small>{betAction}</small>
            </button>
            <button
              className="icon-button"
              aria-label="快捷下注"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <ChevronUp /> : <ChevronDown />}
            </button>
          </div>
          <div className={"presets " + (expanded ? "expanded" : "")}>
            {presets.map(([label, f]) => (
              <button key={label} onClick={() => usePreset(potPreset(f))}>
                {label}
              </button>
            ))}
            {[2, 3, 4].map((n) => (
              <button key={n} onClick={() => usePreset(n * game.config.bb)}>
                {n} BB
              </button>
            ))}
          </div>
        </>
      )}
      {!legal.canRaise && legal.maxTo > game.currentBet && (
        <p className="note">当前下注权未开放，或没有其他玩家可继续下注。</p>
      )}
    </section>
  );
}
function Showdown({ game }: { game: Game }) {
  const change = useApp((s) => s.change);
  const pots = calculatePots(game.players);
  const [winners, setWinners] = useState<number[][]>([]);
  const ready = pots.every(
    (pot, i) =>
      pot.eligible.length === 1 ||
      pot.eligible.every(
        (id) => compact(getPlayer(game, id).hole).length === 2,
      ) ||
      (winners[i]?.length ?? 0) > 0,
  );
  return (
    <section className="panel">
      <div className="section-head">
        <h2>摊牌结算 Showdown</h2>
        <Trophy size={20} />
      </div>
      <p className="note">
        已知全部手牌的底池自动比较牌型。其余底池请选择实际获胜者，可多选平分。
      </p>
      <p className="note">可只填一张或留空。不亮牌照常统计行动和输赢。</p>
      <RevealList game={game}>
        {(p) => (
          <CardSlots
            small
            title={p.name + " 手牌"}
            cards={p.hole}
            used={compact([
              ...game.board,
              ...game.dead,
              ...game.players.flatMap((o) => o.hole),
            ])}
            onChange={(cards) => change((g) => setHole(g, p.id, cards))}
          />
        )}
      </RevealList>
      {pots.map((p, i) => (
        <div className="showdown-pot" key={i}>
          <div className="row">
            <strong>{i === 0 ? "主池" : "边池 " + i}</strong>
            <strong>{fmt(p.amount)}</strong>
          </div>
          {p.eligible.every(
            (id) => compact(getPlayer(game, id).hole).length === 2,
          ) || p.eligible.length === 1 ? (
            <p className="muted">自动结算</p>
          ) : (
            <div className="choice-row">
              {p.eligible.map((id) => (
                <button
                  key={id}
                  className={winners[i]?.includes(id) ? "selected" : ""}
                  onClick={() =>
                    setWinners((old) => {
                      const next = [...old];
                      const selected = next[i] ?? [];
                      next[i] = selected.includes(id)
                        ? selected.filter((x) => x !== id)
                        : [...selected, id];
                      return next;
                    })
                  }
                >
                  {getPlayer(game, id).name}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <button
        className="primary wide"
        disabled={!ready || compact(game.board).length !== 5}
        onClick={() => change((g) => settle(g, winners))}
      >
        结算本局
      </button>
    </section>
  );
}
export function GameTable({
  game,
  onSetup,
}: {
  game: Game;
  onSetup: () => void;
}) {
  const {
    change,
    next,
    undo,
    redo,
    past,
    future,
    iterations,
    history,
    profiles,
    equity: saveEquity,
  } = useApp();
  const [seat, setSeat] = useState<number | null>(null);
  function rearrange(edit: LayoutChange) {
    const restart = requiresRestart(game, edit);
    if (restart) {
      const action =
        edit.type === "swap"
          ? `交换 ${getPlayer(game, edit.from).name} 和 ${getPlayer(game, edit.to).name} 的座位`
          : `将 ${getPlayer(game, edit.seat).name} 设为小盲`;
      if (
        !window.confirm(
          action +
            "？本局将重新下盲，清除已录入的行动和公共牌。保留手牌、死牌、备注和修正后的起始筹码。调整后可撤销。",
        )
      )
        return;
    }
    change((g) => changeLayout(g, edit, restart));
    setSeat(null);
  }
  const [details, setDetails] = useState(false);
  const hero = getPlayer(game, game.config.heroId),
    used = compact([
      ...game.board,
      ...game.players.flatMap((p) => p.hole),
      ...game.dead,
    ]);
  const input = equityInputForGame(game, iterations),
    baseline = useEquity(input);
  const stats = useMemo(
    () => collectStats(earlier(history, game)),
    [history, game.id],
  );
  const opponents = game.players.filter(
    (p) => p.id !== hero.id && !p.out && !p.folded,
  );
  const prediction = input
    ? {
        ...input,
        models: opponents.map((p) => ({
          ...modelFor(game, p, stats.get(p.profileId ?? "")),
          trait: profiles.find((o) => o.id === p.profileId)?.trait,
        })),
      }
    : null;
  const informed = prediction?.models.some(
    (m, i) => m.actions.length > 0 && prediction.opponents[i].length < 2,
  );
  const weighted = useEquity(informed ? prediction : null);
  const equity = informed ? weighted : baseline;
  const uniform = useMemo(
    () => (!informed && input ? uniformGrids(input) : undefined),
    [informed, baseline.key],
  );
  const metrics = heroMetrics(game),
    pots = calculatePots(game.players);
  const weightedShare =
    metrics.eligible && equity.result?.subsetEquities
      ? metrics.eligiblePots.reduce(
          (sum, p) =>
            sum + p.amount * (potEquity(game, p, equity.result!) ?? 0),
          0,
        ) / metrics.eligible
      : null;
  useEffect(() => {
    if (!baseline.result || !input) return;
    const street = equityStreet(input);
    if (street) saveEquity(street, baseline.key, baseline.result);
  }, [baseline.result, baseline.key, saveEquity]);
  return (
    <div className="page game-page">
      <div className="page-title game-heading">
        <div>
          <p className="eyebrow">NO LIMIT HOLD’EM</p>
          <h1>
            牌局{" "}
            <span className="muted">
              #{String(game.number).padStart(3, "0")}
            </span>
          </h1>
          <div className="game-meta">
            <span className="badge accent">{game.stage}</span>
            <span>
              SB {game.config.sb} · BB {game.config.bb}
              {game.config.ante ? " · Ante " + game.config.ante : ""}
            </span>
          </div>
        </div>
        <div className="toolbar">
          <button
            className="icon-button"
            onClick={undo}
            disabled={!past.length}
            aria-label="撤销"
          >
            <Undo2 size={19} />
          </button>
          <button
            className="icon-button"
            onClick={redo}
            disabled={!future.length}
            aria-label="恢复"
          >
            <Redo2 size={19} />
          </button>
          <button
            className="icon-button"
            aria-label="重新设置牌桌"
            onClick={onSetup}
          >
            <Settings2 size={19} />
          </button>
        </div>
      </div>
      <div className="game-grid">
        <div>
          <section className="table-panel">
            <TableVisual
              game={game}
              onBoard={(c) => change((g) => setBoard(g, c))}
              onSeat={setSeat}
              onSwap={
                game.stage === "Hand Complete"
                  ? undefined
                  : (from, to) => rearrange({ type: "swap", from, to })
              }
            />
            {game.stage !== "Hand Complete" && (
              <div className="seat-hint">
                <Move size={13} />
                长按拖到另一座位互换 · 点座位设置小盲
              </div>
            )}
            <div className="table-footer">
              <span>本轮 / 累计投入</span>
              <span>
                <i className="dot win" /> Hero <i className="dot tie" /> 行动中
              </span>
            </div>
          </section>
          {(game.awaiting ||
            (game.stage !== "Hand Complete" &&
              game.board
                .slice(0, BOARD_COUNT[game.stage])
                .some((c) => c === null))) && (
            <section className="notice">
              <Info size={20} />
              <div>
                <strong>
                  {game.runout
                    ? "全下跑牌 · 录入剩余公共牌"
                    : "请录入完整 " + game.stage + " 公共牌"}
                </strong>
                <p>点击牌桌中央的公共牌位置。</p>
              </div>
            </section>
          )}
          <section className="panel hero-hand">
            <div>
              <p className="eyebrow">HERO · {hero.position}</p>
              <h2>我的手牌</h2>
              <span className="muted">{fmt(hero.stack)} 筹码</span>
            </div>
            <div className="hero-equity">
              <small>{hero.folded ? "旁观记录" : "预测权益"}</small>
              <strong>
                {equity.loading
                  ? "…"
                  : equity.result
                    ? pct(equity.result.equity)
                    : "—"}
              </strong>
            </div>
            {game.stage === "Hand Complete" ? (
              <div className="card-row">
                {hero.hole.map((c, i) => (
                  <PlayingCard key={i} card={c} />
                ))}
              </div>
            ) : (
              <CardSlots
                title="我的手牌"
                cards={hero.hole}
                used={used}
                onChange={(c) => change((g) => setHole(g, hero.id, c))}
              />
            )}
          </section>
          {hero.folded && game.stage !== "Hand Complete" && (
            <section className="notice">
              <Info size={18} />
              <div>
                <strong>旁观记录中</strong>
                <p>继续录入其他玩家的行动。结算后会更新固定玩家统计。</p>
              </div>
            </section>
          )}
          {game.stage === "Showdown" ? (
            <Showdown game={game} />
          ) : game.stage === "Hand Complete" ? (
            <section className="panel complete">
              <Trophy size={22} />
              <h2>本局结束</h2>
              {game.awards.map((a) => (
                <p key={a.pot}>
                  {a.pot === 0 ? "主池" : "边池 " + a.pot} · {fmt(a.amount)} →{" "}
                  {a.winners.map((id) => getPlayer(game, id).name).join("、")}
                </p>
              ))}
              {game.players.filter((p) => !p.out && !p.folded).length === 1 && (
                <>
                  <p className="note">其他人已弃牌。赢家自愿亮牌时可补录。</p>
                  <RevealList game={game}>
                    {(p) => (
                      <CardSlots
                        small
                        title={p.name + " 手牌"}
                        cards={p.hole}
                        used={used}
                        onChange={(cards) =>
                          change((g) => setHole(g, p.id, cards))
                        }
                      />
                    )}
                  </RevealList>
                </>
              )}
              {game.players.some((p) => p.profileId) && (
                <p className="note">点固定玩家座位可补充本局观察。</p>
              )}
              <button className="primary wide" onClick={next}>
                下一局 <ArrowRight size={18} />
              </button>
            </section>
          ) : (
            <Betting key={game.layoutRevision} game={game} />
          )}
        </div>
        <div>
          {!hero.folded && game.stage !== "Hand Complete" && (
            <EquityPanel
              input={prediction}
              prediction
              baseline={baseline.result}
              {...equity}
              opponentCount={
                game.players.filter(
                  (p) => p.id !== hero.id && !p.folded && !p.out,
                ).length
              }
            />
          )}
          {game.stage !== "Hand Complete" && (
            <Opponents
              players={opponents}
              stats={stats}
              input={prediction}
              grids={uniform ?? equity.result?.grids}
            />
          )}
          <section className="panel">
            <div className="section-head">
              <h2>底池与赔率</h2>
              <Coins size={17} />
            </div>
            <div className="metric-grid">
              <div>
                <span>Hero 有资格底池（含跟注）</span>
                <strong>{fmt(metrics.eligible)}</strong>
              </div>
              <div>
                <span>需跟注</span>
                <strong>{fmt(metrics.call)}</strong>
              </div>
              <div>
                <span>最低跟注权益 · Pot Odds</span>
                <strong>{pct(metrics.potOdds)}</strong>
              </div>
              <div>
                <span>赔率</span>
                <strong>
                  {metrics.call
                    ? (
                        (metrics.eligible - metrics.call) /
                        metrics.call
                      ).toFixed(2) + ":1"
                    : "—"}
                </strong>
              </div>
              <div>
                <span>剩余筹码 / BB</span>
                <strong>
                  {fmt(hero.stack)} / {metrics.bb.toFixed(1)}
                </strong>
              </div>
              <div>
                <span>有效筹码比 SPR</span>
                <strong>{metrics.spr?.toFixed(2) ?? "—"}</strong>
              </div>
            </div>
            <div className="divider" />
            {weightedShare !== null && (
              <div className="row pot-line">
                <span>Hero 有资格底池加权权益</span>
                <b>{pct(weightedShare)}</b>
              </div>
            )}
            {pots.length ? (
              pots.map((p, i) => (
                <div className="row pot-line" key={i}>
                  <span>
                    {p.eligible.length === 1 && game.stage !== "Hand Complete"
                      ? "单人有资格"
                      : i === 0
                        ? "主池"
                        : "边池 " + i}{" "}
                    <small>
                      {p.eligible.includes(hero.id)
                        ? "Hero 有资格"
                        : "Hero 无资格"}
                      {equity.result &&
                      p.eligible.includes(hero.id) &&
                      potEquity(game, p, equity.result) !== null
                        ? " · " + pct(potEquity(game, p, equity.result)!)
                        : ""}
                    </small>
                  </span>
                  <b>{fmt(p.amount)}</b>
                </div>
              ))
            ) : (
              <p className="muted">当前无底池</p>
            )}
          </section>
          <section className="panel">
            <button
              className="section-head wide"
              onClick={() => setDetails(!details)}
            >
              <h2>死牌、行动记录</h2>
              {details ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
            {details && (
              <>
                <div className="section-head mt-3">
                  <span>已知死牌</span>
                  <span className="muted">点击座位可录入对手手牌</span>
                </div>
                {game.stage !== "Hand Complete" ? (
                  <div className="dead-slot-wrapper">
                    <CardSlots
                      title="死牌"
                      small
                      cards={[...game.dead, null]}
                      used={used}
                      onChange={(c) => change((g) => setDead(g, compact(c)))}
                    />
                  </div>
                ) : (
                  <div className="card-row dead-slot-wrapper">
                    {game.dead.map((c) => (
                      <PlayingCard key={c} card={c} small />
                    ))}
                  </div>
                )}
                <div className="event-list">
                  {[...game.events].reverse().map((e, i) => (
                    <div key={i}>
                      <small>{e.stage}</small>
                      <span>{e.description}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
      {seat !== null && (
        <SeatSheet
          key={seat}
          player={getPlayer(game, seat)}
          onLayout={rearrange}
          game={game}
          onClose={() => setSeat(null)}
        />
      )}
    </div>
  );
}
