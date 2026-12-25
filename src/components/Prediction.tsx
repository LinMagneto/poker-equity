import { useState } from "react";
import { gridLabel } from "../core/ranges";
import { emptyStats, style, type Stats } from "../core/profiles";
import { ACTION_ZH, type Game, type Player } from "../core/game";
import type { EquityInput } from "../core/equity";
import { Trends } from "./Profiles";
import { useApp } from "../store/app";

const pct = (n: number) => (n * 100).toFixed(1) + "%";
function RangeGrid({ grid }: { grid: number[] }) {
  const [chosen, choose] = useState<number | null>(null);
  const max = Math.max(...grid),
    selected = chosen ?? grid.indexOf(max);
  return (
    <div className="range-block">
      <div className="row">
        <strong>手牌范围估计</strong>
        <b>
          {gridLabel(selected)} · {(grid[selected] * 100).toFixed(2)}%
        </b>
      </div>
      <div className="range-grid">
        {grid.map((v, i) => (
          <button
            key={i}
            aria-label={gridLabel(i) + " " + (100 * v).toFixed(2) + "%"}
            aria-pressed={selected === i}
            onClick={() => choose(i)}
            style={{
              backgroundColor:
                "color-mix(in srgb,var(--green) " +
                (v ? 10 + Math.sqrt(v / max) * 85 : 0) +
                "%,var(--panel-2))",
              color: v / max > 0.32 ? "var(--bg)" : "var(--text)",
            }}
          >
            {gridLabel(i)}
          </button>
        ))}
      </div>
      <p className="note">
        点格子查看组合概率。s 同花，o
        不同花。绿色越突出表示相对权重越高，模拟中未抽到的组合也可能出现。
      </p>
    </div>
  );
}
export function Opponents({
  players,
  stats,
  input,
  grids,
}: {
  players: Player[];
  stats: Map<string, Stats>;
  input: EquityInput | null;
  grids?: number[][];
}) {
  const profiles = useApp((s) => s.profiles);
  return (
    <section className="panel">
      <div className="section-head">
        <h2>对手分析</h2>
        <span className="badge">{players.length} 人在局</span>
      </div>
      {players.map((p, i) => {
        const s = stats.get(p.profileId ?? "") ?? emptyStats(),
          profile = profiles.find((o) => o.id === p.profileId),
          grid = grids?.[i];
        const actions = input?.models?.[i].actions;
        return (
          <details className="hand-line" key={p.id}>
            <summary>
              <strong>{p.name}</strong> · {p.position}
              <div className="row">
                <span>
                  {profile
                    ? style(s) + " · " + s.hands + " 局"
                    : "临时玩家 · 通用模型"}
                </span>
                {grid && !!actions?.length && (
                  <span>
                    {gridLabel(grid.indexOf(Math.max(...grid)))}{" "}
                    {pct(Math.max(...grid))}
                  </span>
                )}
              </div>
            </summary>
            {profile?.trait && <p>性格标签 · {profile.trait}</p>}
            {profile?.note && <p>备注 · {profile.note}</p>}
            {!!actions?.length && (
              <p>
                {actions
                  .map(
                    (a) =>
                      ACTION_ZH[a.action] + (a.amount ? " " + a.amount : ""),
                  )
                  .join(" → ")}
              </p>
            )}
            {grid && <RangeGrid grid={grid} />}
            {profile && <Trends s={s} />}
          </details>
        );
      })}
      <p className="note">
        位置、行动与下注尺度影响手牌权重。固定玩家按历史样本逐步调整，样本少时以通用模型为主。
      </p>
    </section>
  );
}
export function RevealList({
  game,
  children,
}: {
  game: Game;
  children: (p: Player) => React.ReactNode;
}) {
  return (
    <div className="reveal-list">
      {game.players
        .filter((p) => !p.out && !p.folded)
        .map((p) => (
          <div className="row" key={p.id}>
            <span>
              {p.name}
              <small>
                {p.hole.every((c) => c === null)
                  ? "未亮牌"
                  : p.hole.includes(null)
                    ? "已知一张"
                    : "已知双牌"}
              </small>
            </span>
            {children(p)}
          </div>
        ))}
    </div>
  );
}
