import { useEffect, useState } from "react";
import { type EquityInput, type EquityResult } from "../core/equity";
import { evaluate, handName } from "../core/evaluator";
import { Activity, Info } from "lucide-react";

export function useEquity(input: EquityInput | null) {
  const key = JSON.stringify(input);
  const [state, setState] = useState<{
    key: string;
    result: EquityResult | null;
    error?: string;
  }>({ key: "", result: null });
  useEffect(() => {
    if (!input) return;
    const worker = new Worker(
      new URL("../workers/equity.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (e) =>
      setState({ key, result: e.data.result ?? null, error: e.data.error });
    worker.onerror = () =>
      setState({ key, result: null, error: "计算线程启动失败" });
    worker.postMessage(input);
    return () => worker.terminate();
    // Model inputs include decisions so betting changes invalidate the prediction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return {
    result: state.key === key ? state.result : null,
    error: state.key === key ? state.error : undefined,
    loading: !!input && state.key !== key,
    key,
  };
}
const percent = (n: number | null | undefined) =>
  n == null ? "—" : (n * 100).toFixed(1) + "%";
export function EquityPanel({
  input,
  result,
  loading,
  error,
  opponentCount,
  compactView = false,
  prediction = false,
  baseline,
}: {
  input: EquityInput | null;
  result: EquityResult | null;
  loading: boolean;
  error?: string;
  opponentCount?: number;
  compactView?: boolean;
  prediction?: boolean;
  baseline?: EquityResult | null;
}) {
  const best =
    input && input.hero.length + input.board.length >= 5
      ? handName(evaluate([...input.hero, ...input.board]))
      : "—";
  return (
    <section
      className={"panel equity-panel " + (compactView ? "compact-equity" : "")}
    >
      <div className="section-head">
        <div className="eyebrow">
          <Activity size={15} />{" "}
          {prediction ? "行为预测权益" : "实时权益 EQUITY"}
        </div>
        <span className="badge">
          {loading
            ? "计算中"
            : result?.exact
              ? "精确枚举"
              : result
                ? "蒙特卡洛"
                : "待选牌"}
        </span>
      </div>
      <div className="equity-main">
        <strong>{percent(result?.equity)}</strong>
        <div>
          <span>底池权益</span>
          <b>{best}</b>
        </div>
      </div>
      {prediction && (
        <div className="row comparison">
          <span>随机权益 {percent(baseline?.equity)}</span>
          {result && baseline && (
            <b>
              {result.equity > baseline.equity ? "+" : ""}
              {((result.equity - baseline.equity) * 100).toFixed(1)} 个百分点
            </b>
          )}
        </div>
      )}
      <div className="distribution">
        <div
          style={{
            width: percent(result?.win) === "—" ? "0%" : percent(result?.win),
          }}
        />
        <div style={{ width: result ? result.tie * 100 + "%" : "0%" }} />
        <div style={{ width: result ? result.lose * 100 + "%" : "0%" }} />
      </div>
      <div className="outcomes">
        <div>
          <i className="dot win" />
          独赢 Win <b>{percent(result?.win)}</b>
        </div>
        <div>
          <i className="dot tie" />
          平局 Tie <b>{percent(result?.tie)}</b>
        </div>
        <div>
          <i className="dot lose" />
          失败 Lose <b>{percent(result?.lose)}</b>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="meta-row">
        <span>{input?.opponents.length ?? opponentCount ?? "—"} 位对手</span>
        <span>
          {result
            ? result.samples.toLocaleString() +
              " 次 · " +
              Math.round(result.ms) +
              " ms"
            : "选择两张底牌"}
        </span>
        <span>
          {result
            ? result.exact
              ? "无抽样误差"
              : "±" + (result.error * 100).toFixed(2) + "%"
            : "—"}
        </span>
      </div>
      {!compactView && (
        <p className="note">
          <Info size={14} />{" "}
          {prediction
            ? "按手牌范围估算摊牌份额。误差仅反映抽样，不含对手模型偏差或后续弃牌。"
            : "未知对手手牌均匀随机。模拟误差为权益的近似 95% 区间，实际对手策略会改变胜率。"}
        </p>
      )}
    </section>
  );
}
