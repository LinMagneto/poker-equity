import { Moon, Sun, Smartphone, ShieldCheck, WifiOff } from "lucide-react";
import { useApp } from "../store/app";
export function Settings() {
  const { theme, setTheme, iterations, setIterations } = useApp();
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <p className="eyebrow">PREFERENCES</p>
          <h1>应用设置</h1>
          <p>针对你的设备调整计算体验。</p>
        </div>
      </div>
      <section className="panel">
        <h2>外观</h2>
        <div className="choice-row mt-3">
          <button
            className={theme === "dark" ? "selected" : ""}
            onClick={() => setTheme("dark")}
          >
            <Moon size={18} />
            深色
          </button>
          <button
            className={theme === "light" ? "selected" : ""}
            onClick={() => setTheme("light")}
          >
            <Sun size={18} />
            浅色
          </button>
        </div>
      </section>
      <section className="panel">
        <h2>模拟精度</h2>
        <div className="settings-options">
          {[
            [5000, "快速", "5,000 次模拟"],
            [20000, "标准", "20,000 次模拟"],
            [100000, "精确模拟", "100,000 次模拟"],
          ].map(([n, title, desc]) => (
            <button
              key={n}
              className={iterations === n ? "selected" : ""}
              onClick={() => setIterations(Number(n))}
            >
              <span>
                <b>{title}</b>
                <small>{desc}</small>
              </span>
              <i className="radio" />
            </button>
          ))}
        </div>
        <p className="note">
          权益面板在合法分配不超过 50,000 种时自动枚举。决策助手独立使用固定的
          5,000 组样本比较操作。
        </p>
      </section>
      <section className="panel">
        <h2>设备与隐私</h2>
        <div className="settings-info">
          <p>
            <Smartphone size={19} /> Safari 中点击分享，再选择“添加到主屏幕”。
          </p>
          <p>
            <WifiOff size={19} /> 首次 HTTPS 加载并完成资源缓存后可离线使用。
          </p>
          <p>
            <ShieldCheck size={19} /> 计算仅在本机执行，历史数据保存在
            IndexedDB。
          </p>
        </div>
        <p className="muted">Poker Equity · v1.2.1</p>
      </section>
    </div>
  );
}
