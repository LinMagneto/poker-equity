import { DecisionReview, ReviewSummary } from "./Advisor";
import { useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Upload,
  Trash2,
  History as HistoryIcon,
  X,
  Play,
  Pause,
} from "lucide-react";
import {
  type HistoryEntry,
  parseHistory,
  parseProfiles,
  useApp,
} from "../store/app";
import { getPlayer, STAGE_ZH, STREETS } from "../core/game";
import { TableVisual } from "./Table";
import { PlayingCard } from "./Cards";
import { useEffect } from "react";

const time = (value: number) =>
  new Date(value).toLocaleString("zh-CN", { hour12: false });
function Replay({
  entry,
  onClose,
}: {
  entry: HistoryEntry;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frame = entry.frames[index],
    last = entry.frames.length - 1;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(
      () =>
        setIndex((i) => {
          if (i >= last) {
            setPlaying(false);
            return last;
          }
          return i + 1;
        }),
      1000,
    );
    return () => clearInterval(timer);
  }, [playing, last]);
  const hero = getPlayer(frame, frame.config.heroId);
  return (
    <div className="overlay" onClick={onClose}>
      <section
        className="sheet replay-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="牌局回放"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <div>
            <p className="eyebrow">HAND REPLAY</p>
            <h2>
              牌局 #{entry.game.number} · {STAGE_ZH[frame.stage]}
            </h2>
          </div>
          <button className="icon-button" aria-label="关闭" onClick={onClose}>
            <X />
          </button>
        </div>
        <TableVisual game={frame} />
        <div className="row">
          <span>
            {hero.name} · {hero.position}
          </span>
          <div className="card-row">
            {hero.hole.map((c, i) => (
              <PlayingCard card={c} small key={i} />
            ))}
          </div>
        </div>
        <div className="replay-control">
          <button
            className="icon-button"
            aria-label="上一步"
            disabled={!index}
            onClick={() => {
              setPlaying(false);
              setIndex((i) => i - 1);
            }}
          >
            <ChevronLeft />
          </button>
          <button
            className="primary"
            aria-label={playing ? "暂停" : "播放"}
            onClick={() => {
              if (index === last) setIndex(0);
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <input
            aria-label="回放进度"
            type="range"
            min="0"
            max={last}
            value={index}
            onChange={(e) => {
              setPlaying(false);
              setIndex(+e.target.value);
            }}
          />
          <button
            className="icon-button"
            aria-label="下一步"
            disabled={index === last}
            onClick={() => {
              setPlaying(false);
              setIndex((i) => i + 1);
            }}
          >
            <ChevronRight />
          </button>
        </div>
        <p className="note">
          {index + 1} / {entry.frames.length} ·{" "}
          {frame.events.at(-1)?.description}
        </p>
        <div className="divider" />
        <DecisionReview
          entry={entry}
          index={index}
          jump={(i) => {
            setPlaying(false);
            setIndex(i);
          }}
        />
        <div className="divider" />
        <h2>玩家筹码变化</h2>
        <div className="event-list">
          {frame.players.map((p) => (
            <div key={p.id}>
              <span>
                {p.name} · {p.position}
              </span>
              <span>
                {p.initial.toLocaleString()} → {p.stack.toLocaleString()}
              </span>
              <span className={p.stack >= p.initial ? "positive" : "negative"}>
                {p.stack >= p.initial ? "+" : ""}
                {p.stack - p.initial}
              </span>
            </div>
          ))}
        </div>
        <div className="divider" />
        <h2>各阶段随机权益</h2>
        <div className="stage-equities">
          {STREETS.map((s) => (
            <div key={s}>
              <small>{s}</small>
              <strong>
                {entry.game.equities[s]
                  ? (entry.game.equities[s]!.equity * 100).toFixed(1) + "%"
                  : "—"}
              </strong>
              <div className="little-bar">
                <i
                  style={{
                    width: (entry.game.equities[s]?.equity ?? 0) * 100 + "%",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="divider" />
        <h2>本步已知手牌</h2>
        <div className="event-list">
          {frame.players
            .filter((p) => p.hole.some((c) => c !== null))
            .map((p) => (
              <div key={p.id}>
                <span>{p.name}</span>
                <div className="card-row">
                  {p.hole.map((c, i) => (
                    <PlayingCard card={c} small key={i} />
                  ))}
                </div>
              </div>
            ))}
        </div>
        <div className="divider" />
        <h2>行动记录</h2>
        <div className="event-list">
          {frame.events.map((e, i) => (
            <div key={i}>
              <small>{e.stage}</small>
              <span>{e.description}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
export function HistoryPage() {
  const history = useApp((s) => s.history),
    importHistory = useApp((s) => s.importHistory),
    clearHistory = useApp((s) => s.clearHistory);
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [replay, setReplay] = useState<string | null>(null);
  const [error, setError] = useState(""),
    [confirm, setConfirm] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const visible = useMemo(
    () =>
      history.filter(
        (h) =>
          (!from || h.game.started >= new Date(from + "T00:00:00").getTime()) &&
          (!to || h.game.started <= new Date(to + "T23:59:59.999").getTime()),
      ),
    [from, to, history],
  );
  function exportData() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify({
            version: 1,
            history,
            profiles: useApp.getState().profiles,
          }),
        ],
        {
          type: "application/json",
        },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download =
      "poker-equity-history-" + new Date().toISOString().slice(0, 10) + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const selected = history.find((h) => h.game.id === replay);
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <p className="eyebrow">HAND HISTORY</p>
          <h1>历史与复盘</h1>
          <p>回看每一次决定，所有数据保存在本机。</p>
        </div>
        <div className="title-emblem">
          <HistoryIcon size={25} />
        </div>
      </div>
      <section className="panel">
        <div className="section-head">
          <h2>牌局档案</h2>
          <span className="badge accent">{history.length} 局</span>
        </div>
        <div className="field-grid">
          <label>
            起始日期
            <input
              aria-label="起始日期"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            结束日期
            <input
              aria-label="结束日期"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        <p className="note">
          导出包含固定玩家、性格标签、备注与已知手牌。清空历史会同时重置玩家统计，保留名单。
        </p>
        <div className="history-actions">
          <button className="secondary" onClick={exportData}>
            <Download size={17} />
            导出
          </button>
          <button className="secondary" onClick={() => file.current?.click()}>
            <Upload size={17} />
            导入
          </button>
          <button
            className="secondary danger"
            disabled={!history.length}
            onClick={() => setConfirm(true)}
          >
            <Trash2 size={17} />
            清空
          </button>
        </div>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) {
              try {
                const data = JSON.parse(await f.text());
                importHistory(parseHistory(data), parseProfiles(data.profiles));
                setError("");
              } catch (err) {
                setError((err as Error).message);
              }
              e.target.value = "";
            }
          }}
        />
        {error && <p className="error">{error}</p>}
      </section>
      <ReviewSummary entries={visible} />
      {visible.length === 0 ? (
        <section className="panel empty-state">
          <HistoryIcon size={34} />
          <h2>{history.length ? "暂无匹配牌局" : "还没有完成的牌局"}</h2>
          <p>完成牌局后，行动记录与权益数据会自动显示在这里。</p>
        </section>
      ) : (
        visible.map((entry) => {
          const g = entry.game,
            hero = getPlayer(g, g.config.heroId);
          return (
            <button
              key={g.id}
              className="panel history-card"
              onClick={() => setReplay(g.id)}
            >
              <div className="row">
                <div>
                  <p className="eyebrow">
                    HAND #{String(g.number).padStart(3, "0")}
                  </p>
                  <h2>{time(g.started)}</h2>
                </div>
                <span
                  className={
                    hero.stack >= hero.initial ? "positive" : "negative"
                  }
                >
                  {hero.stack - hero.initial >= 0 ? "+" : ""}
                  {(hero.stack - hero.initial).toLocaleString()}
                </span>
              </div>
              <div className="row mt-3">
                <div className="card-row">
                  {hero.hole.map((c, i) => (
                    <PlayingCard key={i} card={c} small />
                  ))}
                </div>
                <div className="muted">
                  {g.players.length} 人桌 · 底池 {g.finalPot.toLocaleString()}
                </div>
                <ChevronRight size={18} />
              </div>
            </button>
          );
        })
      )}
      {confirm && (
        <div className="overlay" onClick={() => setConfirm(false)}>
          <section
            className="sheet"
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>确认清空历史记录？</h2>
            <p className="note">
              这将永久删除本机所有已完成牌局。当前牌局仍可继续。
            </p>
            <div className="history-actions">
              <button className="secondary" onClick={() => setConfirm(false)}>
                取消
              </button>
              <button
                className="action fold"
                onClick={() => {
                  clearHistory();
                  setConfirm(false);
                }}
              >
                确认清空
              </button>
            </div>
          </section>
        </div>
      )}
      {selected && (
        <Replay
          key={selected.game.id}
          entry={selected}
          onClose={() => setReplay(null)}
        />
      )}
    </div>
  );
}
