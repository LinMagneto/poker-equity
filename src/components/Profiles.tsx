import { useMemo, useState } from "react";
import { UserRoundPlus, Users } from "lucide-react";
import { useApp } from "../store/app";
import {
  collectStats,
  emptyStats,
  style,
  decisions,
  type Profile,
  type Stats,
} from "../core/profiles";
import { ACTION_ZH, STAGE_ZH, type Game, type Player } from "../core/game";
import {
  learn,
  traits,
  tendency,
  type Behavior,
  type Trait,
} from "../core/behavior";
import { cardLabel, compact } from "../core/cards";

export function AddProfile({ onAdd }: { onAdd?: (p: Profile) => void }) {
  const [name, setName] = useState("");
  const save = useApp((s) => s.saveProfile);
  function add() {
    const p = {
      id: Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) =>
        x.toString(16).padStart(8, "0"),
      ).join(""),
      name: name.trim(),
      note: "",
    };
    if (save(p)) {
      setName("");
      onAdd?.(p);
    }
  }
  return (
    <div className="profile-create">
      <input
        aria-label="固定玩家昵称"
        maxLength={24}
        value={name}
        placeholder="固定玩家昵称"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (name.trim()) add();
          }
        }}
      />
      <button
        className="secondary"
        type="button"
        onClick={add}
        disabled={!name.trim()}
      >
        <UserRoundPlus size={16} /> 添加
      </button>
    </div>
  );
}
export function PlayerSelect({
  value,
  taken,
  onChange,
  label,
}: {
  value?: string;
  taken: (string | undefined)[];
  onChange: (p?: Profile) => void;
  label: string;
}) {
  const profiles = useApp((s) => s.profiles);
  return (
    <select
      className="player-select"
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(profiles.find((p) => p.id === e.target.value))}
    >
      <option value="">临时玩家</option>
      {profiles
        .filter((p) => !p.archived || p.id === value)
        .map((p) => (
          <option
            value={p.id}
            key={p.id}
            disabled={p.id !== value && taken.includes(p.id)}
          >
            {p.name}
            {profiles.some((o) => o.id !== p.id && p.name === o.name)
              ? " · " + p.id.slice(-4)
              : ""}
          </option>
        ))}
    </select>
  );
}
const rate = (n: number, d: number) =>
  d ? Math.round((100 * n) / d) + "%" : "—";
const signed = (n: number) => (n > 0 ? "+" : "") + n.toLocaleString();
export function Trends({ s }: { s: Stats }) {
  return (
    <div className="metric-grid trends">
      {(
        [
          ["主动入池 VPIP", s.vpip, s.pre],
          ["翻前加注 PFR", s.pfr, s.pre],
          ["再加注 3-Bet", s.three, s.threeChances],
          ["翻牌持续下注", s.cbet, s.cbetChances],
          ["翻后主动下注 / 加注", s.attacks, s.post],
          ["河牌进攻亮牌为高牌", s.riverHigh, s.riverShown],
        ] as const
      ).map(([label, n, d]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>
            {rate(n, d)}{" "}
            <small>
              {n} / {d}
            </small>
          </strong>
        </div>
      ))}
    </div>
  );
}
function HandLine({ g, p }: { g: Game; p: Player }) {
  const cards = compact(p.hole);
  return (
    <details className="hand-line">
      <summary>
        #{g.number} · {p.position} ·{" "}
        {cards.map(cardLabel).join(" ") || "未亮牌"}
        {cards.length === 1 ? " ?" : ""}
        <b className={p.stack >= p.initial ? "positive" : "negative"}>
          {signed(p.stack - p.initial)}
        </b>
      </summary>
      <p>
        {new Date(g.started).toLocaleString("zh-CN")} ·{" "}
        {compact(g.board).map(cardLabel).join(" ") || "无公共牌"}
      </p>
      {p.handNote && <p>本局观察 · {p.handNote}</p>}
      {decisions(g).map((a, i) => (
        <p key={i} className={a.id === p.id ? "positive" : ""}>
          {STAGE_ZH[a.street]} · {g.players.find((v) => v.id === a.id)?.name}{" "}
          {ACTION_ZH[a.action]}
          {a.amount ? " " + a.amount + "（至 " + a.to + "）" : ""}
        </p>
      ))}
      {g.awards.map((a) => (
        <p key={a.pot}>
          {a.pot ? "边池 " + a.pot : "主池"} · {a.amount} →{" "}
          {a.winners
            .map((id) => g.players.find((v) => v.id === id)?.name)
            .join("、")}
        </p>
      ))}
    </details>
  );
}
function Habits({ b }: { b: Behavior }) {
  const score = b.prediction,
    cr = b.by.get("过牌后可加注");
  return (
    <details className="hand-line">
      <summary>面对下注的反应 · {b.total.n} 次</summary>
      <p>{tendency(b) || "近期尚无明显变化，或样本不足。"}</p>
      <div className="metric-grid trends">
        {[...b.by.entries()]
          .filter(
            ([k]) =>
              !k.includes("过牌") && !/^(Preflop|Flop|Turn|River).+/.test(k),
          )
          .map(([k, c]) => (
            <div key={k}>
              <span>{STAGE_ZH[k as Game["stage"]] ?? k} · 弃牌</span>
              <strong>
                {rate(c.fold, c.n)}{" "}
                <small>
                  {c.fold}/{c.n}
                </small>
              </strong>
            </div>
          ))}
        <div>
          <span>面对全下 · 跟注</span>
          <strong>
            {(() => {
              const c = b.by.get("面对全下");
              return c ? rate(c.n - c.fold - c.raise, c.n) : "—";
            })()}
          </strong>
        </div>
        <div>
          <span>过牌后反加注</span>
          <strong>
            {cr ? rate(cr.raise, cr.n) : "—"}{" "}
            <small>
              {cr?.raise ?? 0}/{cr?.n ?? 0}
            </small>
          </strong>
        </div>
        <div>
          <span>河牌大额进攻</span>
          <strong>
            {rate(b.river.raise, b.river.n)}{" "}
            <small>
              {b.river.raise}/{b.river.n}
            </small>
          </strong>
        </div>
      </div>
      <p>
        按跟注额与扣除该金额后的底池之比分组，小注 ≤ 34%，中注 ≤
        75%，其余为大注。河牌大额进攻按加注增量至少为跟注后底池的 75% 统计。
      </p>
      {score.n > 0 && (
        <>
          <p>
            逐局回测 · 反应预测命中 {rate(score.hits, score.n)}（{score.hits}/
            {score.n}）
          </p>
          <p>
            平均预测弃牌 {rate(score.expectedFold, score.n)} · 实际弃牌{" "}
            {rate(score.fold, score.n)} · 弃牌均方误差{" "}
            {(score.loss / score.n).toFixed(3)}
          </p>
          <p>
            仅用每局之前的频率预测弃、跟、加三类反应，不含标签和未知底牌修正。均方误差越小越好。
          </p>
        </>
      )}
    </details>
  );
}
function ProfileDetails({
  profile,
  s,
  b,
}: {
  profile: Profile;
  s: Stats;
  b?: Behavior;
}) {
  const { history, saveProfile } = useApp();
  const [draft, setDraft] = useState(profile);
  const [limit, setLimit] = useState(10);
  const hands = history.flatMap(({ game: g }) => {
    const p = g.players.find((o) => o.profileId === profile.id && !o.out);
    return p ? [{ g, p }] : [];
  });
  return (
    <>
      <p className="note">
        获池 {s.won} 局（含平分） · 已知双牌 {s.shown} 局 · 摊牌 {s.showdowns}{" "}
        局，其中 {s.unshown} 局底牌不全
      </p>
      <Trends s={s} />
      {b && <Habits b={b} />}
      <p className="note">
        分母为可观察的行动机会。河牌高牌比例仅参考已知双牌，不能直接代表诈唬率。
      </p>
      <div className="profile-fields">
        <label>
          昵称
          <input
            value={draft.name}
            maxLength={24}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <label>
          性格标签
          <select
            className="player-select"
            value={draft.trait ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                trait: (e.target.value as Trait) || undefined,
              })
            }
          >
            <option value="">仅用历史记录</option>
            {traits.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <p className="note">
          标签辅助估算手牌与反应，样本增加后影响减弱。文字备注仅供自己查看。
        </p>
        <label>
          观察备注
          <textarea
            maxLength={500}
            placeholder="例如，经常在转牌加注"
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
        </label>
        <div className="row">
          <button
            className="secondary"
            onClick={() =>
              saveProfile({ ...profile, archived: !profile.archived })
            }
          >
            {profile.archived ? "恢复到名单" : "移出常用名单"}
          </button>
          <button
            className="primary"
            disabled={
              !draft.name.trim() ||
              (profile.name === draft.name &&
                profile.note === draft.note &&
                profile.trait === draft.trait)
            }
            onClick={() =>
              saveProfile({ ...draft, archived: profile.archived })
            }
          >
            保存修改
          </button>
        </div>
      </div>
      {hands.length > 0 && <h2>逐局记录</h2>}
      {hands.slice(0, limit).map(({ g, p }) => (
        <HandLine key={g.id} g={g} p={p} />
      ))}
      {limit < hands.length && (
        <button className="text-button" onClick={() => setLimit(limit + 20)}>
          查看更多
        </button>
      )}
    </>
  );
}
export function Profiles() {
  const { profiles, history } = useApp();
  const [archived, setArchived] = useState(false);
  const stats = useMemo(() => collectStats(history), [history]);
  const habits = useMemo(() => learn(history), [history]);
  const visible = profiles.filter((p) => !!p.archived === archived);
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <p className="eyebrow">PLAYER NOTES</p>
          <h1>固定玩家</h1>
          <p>按玩家累计，换座后保留记录。</p>
        </div>
        <div className="title-emblem">
          <Users size={24} />
        </div>
      </div>
      <section className="panel">
        <AddProfile />
        <p className="note">
          开桌时选择对应档案，或在牌局中点座位绑定。只统计已结算的牌局。
        </p>
        <div className="choice-row mt-3">
          <button
            className={archived ? "" : "selected"}
            onClick={() => setArchived(false)}
          >
            常用
          </button>
          <button
            className={archived ? "selected" : ""}
            onClick={() => setArchived(true)}
          >
            已移出
          </button>
        </div>
      </section>
      {!visible.length && (
        <section className="panel empty-state">
          <Users size={30} />
          <p>
            {archived
              ? "没有移出的玩家"
              : "添加常一起玩的玩家，查看每局输赢、底牌和下注习惯。"}
          </p>
        </section>
      )}
      {visible.map((p) => {
        const s = stats.get(p.id) ?? emptyStats();
        return (
          <details className="panel player-profile" key={p.id}>
            <summary>
              <strong>{p.name}</strong>{" "}
              <span className="badge accent">{style(s)}</span>
              {p.trait && <span className="badge">{p.trait}</span>}
              <div className="row">
                <span>
                  {s.hands} 局 · 入池 {rate(s.vpip, s.pre)} · 加注{" "}
                  {rate(s.pfr, s.pre)}
                </span>
                <b className={s.net >= 0 ? "positive" : "negative"}>
                  净 {signed(s.net)}
                </b>
              </div>
            </summary>
            <ProfileDetails profile={p} s={s} b={habits.get(p.id)} />
          </details>
        );
      })}
    </div>
  );
}
