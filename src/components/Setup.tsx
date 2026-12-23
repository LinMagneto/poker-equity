import { useState } from "react";
import { ArrowLeft, Minus, Plus, Crown, UserRound, Play } from "lucide-react";
import { AddProfile, PlayerSelect } from "./Profiles";
import { useApp } from "../store/app";
import type { GameConfig, PlayerConfig } from "../core/game";
export function Setup({
  onSubmit,
  onBack,
  existing,
}: {
  onSubmit: (config: GameConfig) => void;
  onBack?: () => void;
  existing?: GameConfig;
}) {
  const [count, setCount] = useState(existing?.players.length ?? 6);
  const [stack, setStack] = useState(existing?.players[0].stack ?? 1000);
  const profiles = useApp((s) => s.profiles);
  const [players, setPlayers] = useState<PlayerConfig[]>(
    Array.from(
      { length: 10 },
      (_, id) =>
        existing?.players[id] ?? {
          id,
          name: "Player " + (id + 1),
          stack: 1000,
        },
    ),
  );
  const [hero, setHero] = useState(existing?.heroId ?? 0);
  const [button, setButton] = useState(existing?.button ?? 0);
  const [sb, setSb] = useState(existing?.sb ?? 5);
  const [bb, setBb] = useState(existing?.bb ?? 10);
  const [ante, setAnte] = useState(existing?.ante ?? 0);
  function changeCount(n: number) {
    setCount(n);
    if (hero >= n) setHero(0);
    if (button >= n) setButton(0);
  }
  return (
    <div className="page">
      <div className="page-title">
        <div>
          {onBack && (
            <button className="text-button mb-2" onClick={onBack}>
              <ArrowLeft size={16} /> 返回牌桌
            </button>
          )}
          <p className="eyebrow">TABLE SETUP</p>
          <h1>开启新牌局</h1>
          <p>设置您的练习牌桌。</p>
        </div>
        <div className="title-emblem">♠</div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({
            players: players
              .slice(0, count)
              .map((p) => ({
                ...p,
                name:
                  profiles.find((v) => v.id === p.profileId)?.name ?? p.name,
              })),
            heroId: hero,
            button,
            sb,
            bb,
            ante,
          });
        }}
      >
        <section className="panel">
          <div className="section-head">
            <h2>玩家人数</h2>
            <div className="stepper">
              <button
                type="button"
                disabled={count === 2}
                onClick={() => changeCount(count - 1)}
              >
                <Minus size={18} />
              </button>
              <strong>{count}</strong>
              <button
                type="button"
                disabled={count === 10}
                onClick={() => changeCount(count + 1)}
              >
                <Plus size={18} />
              </button>
            </div>
          </div>
          <div className="segmented">
            {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <button
                type="button"
                key={n}
                className={count === n ? "selected" : ""}
                onClick={() => changeCount(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>盲注与筹码</h2>
          <div className="field-grid">
            <label>
              小盲 SB
              <input
                required
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={sb}
                onChange={(e) => setSb(+e.target.value)}
              />
            </label>
            <label>
              大盲 BB
              <input
                required
                type="number"
                inputMode="numeric"
                min={sb}
                step="1"
                value={bb}
                onChange={(e) => setBb(+e.target.value)}
              />
            </label>
            <label>
              前注 Ante
              <input
                required
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={ante}
                onChange={(e) => setAnte(+e.target.value)}
              />
            </label>
            <label>
              统一初始筹码
              <input
                required
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={stack}
                onChange={(e) => setStack(+e.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            className="secondary wide mt-3"
            onClick={() => setPlayers((p) => p.map((v) => ({ ...v, stack })))}
          >
            应用至所有玩家
          </button>
        </section>
        <section className="panel">
          <div className="section-head">
            <h2>座位设置</h2>
            <span className="muted">点击标记 Hero / BTN</span>
          </div>
          <AddProfile />
          <p className="note">
            添加后，在对应座位选择固定玩家。临时玩家不会跨局统计。
          </p>
          <div className="setup-players">
            {players.slice(0, count).map((p, i) => (
              <div className="setup-row" key={p.id}>
                <span className="seat-number">{i + 1}</span>
                <div className="seat-identity">
                  {profiles.length > 0 && (
                    <PlayerSelect
                      label={"座位 " + (i + 1) + " 固定玩家"}
                      value={p.profileId}
                      taken={players.slice(0, count).map((v) => v.profileId)}
                      onChange={(profile) =>
                        setPlayers((old) =>
                          old.map((v, j) =>
                            i === j
                              ? {
                                  ...v,
                                  profileId: profile?.id,
                                  name: profile?.name ?? "Player " + (i + 1),
                                }
                              : v,
                          ),
                        )
                      }
                    />
                  )}
                  {!p.profileId && (
                    <input
                      aria-label={"玩家 " + (i + 1) + " 名称"}
                      value={p.name}
                      required
                      maxLength={24}
                      onChange={(e) =>
                        setPlayers((old) =>
                          old.map((v, j) =>
                            j === i ? { ...v, name: e.target.value } : v,
                          ),
                        )
                      }
                    />
                  )}
                </div>
                <input
                  aria-label={"玩家 " + (i + 1) + " 筹码"}
                  required
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={p.stack}
                  onChange={(e) =>
                    setPlayers((old) =>
                      old.map((v, j) =>
                        j === i ? { ...v, stack: +e.target.value } : v,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className={
                    "icon-button " + (hero === i ? "hero-selected" : "")
                  }
                  aria-label={"设为Hero " + (i + 1)}
                  aria-pressed={hero === i}
                  onClick={() => setHero(i)}
                >
                  <UserRound size={18} />
                </button>
                <button
                  type="button"
                  className={
                    "icon-button " + (button === i ? "dealer-selected" : "")
                  }
                  aria-label={"设为庄家 " + (i + 1)}
                  aria-pressed={button === i}
                  onClick={() => setButton(i)}
                >
                  <Crown size={18} />
                </button>
              </div>
            ))}
          </div>
        </section>
        <button className="primary wide" type="submit">
          <Play size={19} /> 开始牌局
        </button>
      </form>
    </div>
  );
}
