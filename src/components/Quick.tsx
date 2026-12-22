import { useState } from "react";
import { ChevronDown, Minus, Plus, RotateCcw } from "lucide-react";
import { compact, type Card } from "../core/cards";
import { CardSlots } from "./Cards";
import { EquityPanel, useEquity } from "./Equity";

export function Quick({ iterations }: { iterations: number }) {
  const [count, setCount] = useState(2);
  const [hero, setHero] = useState<(Card | null)[]>([null, null]);
  const [board, setBoard] = useState<(Card | null)[]>(Array(5).fill(null));
  const [opponents, setOpponents] = useState<(Card | null)[][]>(
    Array.from({ length: 9 }, () => [null, null]),
  );
  const [dead, setDead] = useState<(Card | null)[]>([]);
  const [expanded, setExpanded] = useState(false);
  const active = opponents.slice(0, count - 1);
  const used = compact([...hero, ...board, ...active.flat(), ...dead]);
  const input =
    compact(hero).length === 2
      ? {
          hero: compact(hero),
          board: compact(board),
          opponents: active.map(compact),
          dead: compact(dead),
          iterations,
        }
      : null;
  const equity = useEquity(input);
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <p className="eyebrow">EQUITY CALCULATOR</p>
          <h1>快速计算</h1>
          <p>选择手牌，探索每一种可能。</p>
        </div>
        <button
          className="icon-button"
          aria-label="重置"
          onClick={() => {
            setHero([null, null]);
            setBoard(Array(5).fill(null));
            setOpponents(Array.from({ length: 9 }, () => [null, null]));
            setDead([]);
          }}
        >
          <RotateCcw size={19} />
        </button>
      </div>
      <section className="panel">
        <div className="section-head">
          <h2>有效玩家</h2>
          <div className="stepper">
            <button
              onClick={() => setCount((c) => Math.max(2, c - 1))}
              disabled={count === 2}
            >
              <Minus size={18} />
            </button>
            <strong>{count}</strong>
            <button
              onClick={() => {
                setOpponents((old) =>
                  old.map((h, i) => (i === count - 1 ? [null, null] : h)),
                );
                setCount((c) => Math.min(10, c + 1));
              }}
              disabled={count === 10}
            >
              <Plus size={18} />
            </button>
          </div>
        </div>
        <div className="player-count">
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className={i === 0 ? "hero" : ""}>
              {i === 0 ? "H" : i + 1}
            </span>
          ))}
        </div>
      </section>
      <section className="panel quick-cards">
        <div className="section-head">
          <h2>
            我的手牌 <small>HERO</small>
          </h2>
          <span className="badge accent">必选</span>
        </div>
        <CardSlots title="手牌" cards={hero} onChange={setHero} used={used} />
        <div className="divider" />
        <div className="section-head">
          <h2>
            公共牌 <small>BOARD</small>
          </h2>
          <span className="muted">{compact(board).length}/5</span>
        </div>
        <CardSlots
          title="公共牌"
          cards={board}
          onChange={setBoard}
          used={used}
        />
      </section>
      <EquityPanel input={input} {...equity} opponentCount={count - 1} />
      <section className="panel">
        <button
          className="section-head wide"
          onClick={() => setExpanded(!expanded)}
        >
          <h2>已知对手与死牌</h2>
          <ChevronDown size={18} className={expanded ? "rotate-180" : ""} />
        </button>
        {expanded && (
          <div className="opponent-list">
            {active.map((h, i) => (
              <div className="row" key={i}>
                <span>对手 {i + 1}</span>
                <CardSlots
                  title={"对手 " + (i + 1)}
                  small
                  cards={h}
                  used={used}
                  onChange={(next) =>
                    setOpponents((old) =>
                      old.map((v, j) => (j === i ? next : v)),
                    )
                  }
                />
              </div>
            ))}
            <div className="divider" />
            <div className="row">
              <span>死牌 Dead cards</span>
              <button
                className="text-button"
                onClick={() => setDead((d) => [...d, null])}
                disabled={dead.length >= 30}
              >
                + 添加
              </button>
            </div>
            <div className="dead-cards">
              {dead.map((c, i) => (
                <CardSlots
                  key={i}
                  title="死牌"
                  small
                  cards={[c]}
                  used={used}
                  onChange={(next) =>
                    setDead((d) => d.map((v, j) => (j === i ? next[0] : v)))
                  }
                />
              ))}
            </div>
            {dead.length > 0 && (
              <button className="text-button" onClick={() => setDead([])}>
                清空死牌
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
