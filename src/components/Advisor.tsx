import { useEffect, useMemo, useState } from "react";
import { Compass } from "lucide-react";
import { ACTION_ZH, STAGE_ZH, type Game } from "../core/game";
import {
  prepare,
  readsFor,
  type Advice,
  type Choice,
  type AdviceInput,
} from "../core/advisor";
import type { Entry, Report } from "../core/review";
import { useApp } from "../store/app";

const pct = (x: number) => (100 * x).toFixed(1) + "%";
const ev = (x: number) =>
  (x >= 0.05 ? "+" : "") + (Math.abs(x) < 0.05 ? 0 : x).toFixed(1);
function label(c: Choice) {
  if (c.action === "All-in") return "全下至 " + c.to;
  if (c.action === "Raise") return "加注至 " + c.to;
  return ACTION_ZH[c.action] + (c.amount ? " " + c.amount : "");
}
type Job =
  | { input: AdviceInput }
  | { entries: Entry[]; history: Pick<Entry, "game">[]; summary: boolean };
type Reply = {
  result?: Advice;
  report?: Report;
  summary?: { count: number; skipped: number; gap: number; done: number };
  error?: string;
};
function useJob(job: Job | null) {
  const [state, set] = useState<{ job: Job; data: Reply }>();
  useEffect(() => {
    if (!job) return;
    const worker = new Worker(
      new URL("../workers/advisor.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = ({ data }: { data: Reply }) => {
      set({ job, data });
      if (
        !data.summary ||
        ("entries" in job && data.summary.done === job.entries.length)
      )
        worker.terminate();
    };
    worker.onerror = () => set({ job, data: { error: "决策线程启动失败" } });
    worker.postMessage(job);
    return () => worker.terminate();
  }, [job]);
  return state?.job === job ? state.data : {};
}
function Detail({
  r,
  game,
  fill,
}: {
  r: Advice;
  game: Game;
  fill?: (to: number) => void;
}) {
  const [selected, set] = useState(0);
  const best = r.ranked[0],
    row = r.ranked[selected] ?? best;
  const jam = r.info.some((p) => !p.stack);
  const pressure = best.to > game.currentBet;
  const { call, eligible, potOdds, spr } = r.metrics;
  const maxFold = r.info
    .map((p, i) => ({ ...p, ...row.responses[i] }))
    .filter((p) => p.observed)
    .sort((a, b) => b.fold - a.fold)[0];
  return (
    <section className="coach">
      <div className="row">
        <span className="eyebrow">
          <Compass size={15} /> 决策助手
        </span>
        <span className="badge">可信度 · {r.confidence}</span>
      </div>
      <div className="row coach-title">
        <strong>{label(best)}</strong>
        <b>{best.strategy}</b>
      </div>
      {fill && (best.action === "Raise" || best.action === "Bet") && (
        <button
          type="button"
          className="text-button"
          onClick={() => fill(best.to)}
        >
          填入建议金额 {best.to}
        </button>
      )}
      <p>
        {r.actual && (
          <>
            实际{label(r.actual)}，EV {ev(r.actual.ev)} · 建议 EV {ev(best.ev)}
            <br />
          </>
        )}
        {call
          ? `跟注 ${call} 可争夺 ${eligible}，静态门槛 ${pct(potOdds)}，权益 ${pct(r.share)}。`
          : `可免费过牌，当前摊牌权益 ${pct(r.share)}。`}
        {pressure && (
          <>
            预计{jam ? "仍有已全下对手" : "全桌弃牌 " + pct(best.fold)}
            ，被反加注 {pct(best.raise)}。
          </>
        )}
        {best.action === "Fold" && " 继续投入的候选操作均无正收益。"}
        {best.action === "Check" && best.raise > 0 && (
          <>过牌后对手下注概率 {pct(best.raise)}。</>
        )}
        {r.hand.draw > 0 && " 仍有成顺或同花的听牌机会。"}
        {r.hand.blocker && ` ${r.hand.blocker} 阻断对手的 A 高同花组合。`}
      </p>
      {(r.close || r.thin) && (
        <p className="caution">
          {r.close && "前两项收益接近。"}
          {r.thin && "对手样本不足，主要参考通用模型。"}
        </p>
      )}
      <details>
        <summary>
          比较 {r.ranked.length} 个操作 · 预期收益 {ev(best.ev)}
        </summary>
        <div className="coach-grid muted">
          <span>操作</span>
          <span>全弃</span>
          <span>对手进攻</span>
          <span>EV</span>
        </div>
        {r.ranked.map((c, i) => (
          <button
            className="coach-grid"
            key={i}
            aria-pressed={row === c}
            onClick={() => set(i)}
          >
            <span>{label(c)}</span>
            <span>{c.to > game.currentBet ? pct(c.fold) : "—"}</span>
            <span>{c.action === "Fold" ? "—" : pct(c.raise)}</span>
            <strong>{ev(c.ev)}</strong>
          </button>
        ))}
        <p>点选上方操作，查看对手首次回应。EV 按当前决定后净增减的筹码计算。</p>
        <div className="coach-sub">
          {label(row)} · {row.strategy}
        </div>
        {row.action !== "Fold" && (
          <p>
            从现在起净亏的概率 {pct(row.loss)}。
            {row.to > game.currentBet && row.continuation !== null && (
              <>未能让所有人弃牌时，平均收益 {ev(row.continuation)} 筹码。</>
            )}
          </p>
        )}
        {row.bluffThreshold !== null && (
          <p>
            若被跟就输掉本次投入，纯诈唬需要全体弃牌率达到{" "}
            {pct(row.bluffThreshold)}。
          </p>
        )}
        {row.action !== "Fold" &&
          r.info.map((p, i) => {
            const a = row.responses[i];
            return (
              <div className="coach-rival" key={i}>
                <div className="row">
                  <b>
                    {p.name} · {p.position}
                  </b>
                  <span>
                    {p.trait ??
                      p.style ??
                      (p.opportunities ? p.opportunities + " 次应对" : "通用")}
                  </span>
                </div>
                <p>
                  投入 {p.invested} · 剩余 {p.stack} ·{" "}
                  {!p.stack
                    ? "已全下，不能弃牌"
                    : !a.observed
                      ? "无需回应"
                      : `弃 ${pct(a.fold)} / 跟或过 ${pct(a.call)} / 攻 ${pct(a.raise)}`}
                </p>
                {Math.abs(p.shift) >= 0.12 && (
                  <p>近期弃牌率变化 {ev(p.shift * 100)} 个百分点</p>
                )}
              </div>
            );
          })}
        <p>
          {row.to > game.currentBet &&
            maxFold &&
            `面对所选金额，${maxFold.name}的预计弃牌率为 ${pct(maxFold.fold)}。`}
          {jam && "已全下玩家保留对应底池资格。"}你在{" "}
          {game.players.find((p) => p.id === game.config.heroId)?.position}{" "}
          位，SPR {spr?.toFixed(1) ?? "—"}。{call ? "跟注后" : "当前"}
          {r.metrics.eligiblePots
            .map(
              (pot, i) =>
                (i ? "边池 " : "主池 ") +
                pot.amount +
                "（" +
                pot.eligible.length +
                " 人）",
            )
            .join(" · ")}
        </p>
        <p>
          {r.exact ? "按范围枚举" : "本机抽样"} {r.samples.toLocaleString()}{" "}
          次。模拟本轮最多一次对手进攻，之后跟注或弃牌，后续街直接发牌摊牌。忽略抽水与分池零头。可信度考虑样本和收益差，未计入全部模型偏差。
        </p>
      </details>
    </section>
  );
}
export function Advisor({
  game,
  fill,
}: {
  game: Game;
  fill: (to: number) => void;
}) {
  const history = useApp((s) => s.history),
    profiles = useApp((s) => s.profiles);
  // Equity snapshots may finish independently. Only restart on actual game changes.
  const key = JSON.stringify({ ...game, equities: {} });
  const job = useMemo(
    () => ({ input: prepare(game, history, readsFor(game, profiles)) }),
    [key, history, profiles],
  );
  const { result, error } = useJob(job);
  return result ? (
    <Detail key={key} r={result} game={game} fill={fill} />
  ) : (
    <p className="coach" aria-live="polite">
      {error ?? "正在本机比较操作…"}
    </p>
  );
}
export function DecisionReview({
  entry,
  index,
  jump,
}: {
  entry: Entry;
  index: number;
  jump: (i: number) => void;
}) {
  const history = useApp((s) => s.history);
  const job = useMemo(
    () => ({
      entries: [entry],
      history: history.map((h) => ({ game: h.game })),
      summary: false,
    }),
    [entry, history],
  );
  const { report, error } = useJob(job);
  if (!report) return <p className="note">{error ?? "正在本机复算决定…"}</p>;
  const at = report.rows.find((r) => r.frame === index);
  return (
    <div className="review">
      <h2>我的决定 · {report.rows.length} 次</h2>
      <p className="note">
        按行动前信息复算，建议 EV − 实际 EV 合计 {ev(report.gap)}{" "}
        筹码。负值表示实际操作的估算收益更高。
        {report.skipped > 0 && `缺少手牌，跳过 ${report.skipped} 次。`}
      </p>
      {report.rows.map(({ frame, advice: r }) => (
        <button
          key={frame}
          aria-pressed={index === frame}
          onClick={() => jump(frame)}
          className="row"
        >
          <span>
            {STAGE_ZH[entry.frames[frame].stage]} · {label(r.actual!)} →{" "}
            {label(r.ranked[0])}
          </span>
          <b>{ev(r.ranked[0].ev - r.actual!.ev)}</b>
        </button>
      ))}
      {at && <Detail key={index} r={at.advice} game={entry.frames[index]} />}
    </div>
  );
}
export function ReviewSummary({ entries }: { entries: Entry[] }) {
  const history = useApp((s) => s.history);
  const [active, set] = useState(false);
  const job = useMemo(
    () =>
      active && entries.length
        ? {
            entries,
            history: history.map((h) => ({ game: h.game })),
            summary: true,
          }
        : null,
    [active, entries, history],
  );
  const { summary: s, error } = useJob(job);
  if (!entries.length) return null;
  return (
    <section className="panel">
      <div className="row">
        <h2>决策复盘</h2>
        <button className="secondary" onClick={() => set(!active)}>
          {!active
            ? "分析所选牌局"
            : s?.done === entries.length || error
              ? "收起"
              : "取消"}
        </button>
      </div>
      {active && (
        <p className="note">
          {error ??
            (s
              ? `已分析 ${s.done}/${entries.length} 局 · ${s.count} 次决定 · 缺牌跳过 ${s.skipped} 次`
              : "正在本机分析…")}
        </p>
      )}
      {s && s.count > 0 && (
        <p className="note">
          建议 EV − 实际 EV 合计 {ev(s.gap)} BB，平均每次 {ev(s.gap / s.count)}{" "}
          BB。各步独立估算，不能作为实际盈亏相加。
        </p>
      )}
    </section>
  );
}
