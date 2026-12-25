import { useEffect, useState } from "react";
import {
  Calculator,
  ScanLine,
  Users,
  ChartNoAxesCombined,
  History,
  Settings as SettingsIcon,
  Spade,
  X,
  Download,
  WifiOff,
} from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Profiles } from "./components/Profiles";
import { Scan } from "./components/Scan";
import { Quick } from "./components/Quick";
import { Setup } from "./components/Setup";
import { GameTable } from "./components/Table";
import { HistoryPage } from "./components/History";
import { Settings } from "./components/Settings";
import { HistoryEquityBackfill } from "./components/HistoryEquityBackfill";
import { useApp, flushStorage } from "./store/app";
const tabs = [
  { id: "table", label: "牌桌", icon: Spade },
  { id: "scan", label: "扫牌", icon: ScanLine },
  { id: "quick", label: "快算", icon: Calculator },
  { id: "players", label: "玩家", icon: Users },
  { id: "history", label: "复盘", icon: History },
  { id: "settings", label: "设置", icon: SettingsIcon },
] as const;
type Tab = (typeof tabs)[number]["id"];
function readTab(): Tab {
  const id = location.hash.replace(/^#\/?/, "");
  return tabs.some((t) => t.id === id) ? (id as Tab) : "table";
}
export default function App() {
  const {
    current,
    ready,
    error,
    load,
    clearError,
    theme,
    iterations,
    createGame,
    saving,
  } = useApp();
  const [tab, setTab] = useState<Tab>(readTab);
  const [setup, setSetup] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [updateError, setUpdateError] = useState("");
  const [deferred, setDeferred] = useState(false);
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    async function checkUpdate() {
      if (
        !navigator.onLine ||
        document.visibilityState === "hidden" ||
        !("serviceWorker" in navigator)
      )
        return;
      try {
        const registration = await navigator.serviceWorker.getRegistration(
          import.meta.env.BASE_URL,
        );
        await registration?.update();
      } catch {
        /* Offline or no production worker yet. */
      }
    }
    const timer = window.setInterval(checkUpdate, 60 * 60 * 1000);
    document.addEventListener("visibilitychange", checkUpdate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkUpdate);
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document
      .querySelector("meta[name=theme-color]")
      ?.setAttribute("content", theme === "dark" ? "#101413" : "#f1f3f0");
  }, [theme]);
  useEffect(() => {
    const handler = () => setTab(readTab());
    const connection = () => setOffline(!navigator.onLine);
    window.addEventListener("hashchange", handler);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    return () => {
      window.removeEventListener("hashchange", handler);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, []);
  useEffect(() => {
    if (needRefresh) setDeferred(false);
  }, [needRefresh]);
  const navigate = (id: Tab) => {
    setTab(id);
    location.hash = "/" + id;
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  async function update() {
    try {
      await flushStorage();
      await updateServiceWorker(true);
    } catch {
      setUpdateError("本地数据保存或应用更新异常，请导出历史后重试。");
    }
  }
  return (
    <div className="app-shell">
      <header className="app-header">
        <button className="brand" onClick={() => navigate("table")}>
          <span className="brand-icon">
            <Spade size={21} fill="currentColor" />
          </span>
          <span>
            POKER<span className="brand-accent">EQUITY</span>
            <small>德州扑克助手</small>
          </span>
        </button>
        <span className="header-status">
          {needRefresh && deferred && (
            <button className="text-button" onClick={() => setDeferred(false)}>
              更新
            </button>
          )}
          <i className="status-dot" />
          {saving ? (
            "保存中"
          ) : offline ? (
            <>
              <WifiOff size={14} />
              离线
            </>
          ) : (
            "本地数据"
          )}
        </span>
      </header>
      {((needRefresh && !deferred) || offlineReady) && (
        <div className="update-banner">
          <Download size={19} />
          <div>
            <b>{needRefresh ? "发现新版本" : "已可离线使用"}</b>
            <p>
              {needRefresh
                ? "您可以在方便时更新，当前牌局会保存。"
                : "资源已缓存，可添加到主屏幕。"}
            </p>
            {updateError && <p className="error">{updateError}</p>}
          </div>
          {needRefresh && (
            <button className="primary" onClick={update}>
              更新
            </button>
          )}
          <button
            className="icon-button"
            aria-label="稍后"
            onClick={() => {
              if (needRefresh) setDeferred(true);
              setOfflineReady(false);
            }}
          >
            <X size={17} />
          </button>
        </div>
      )}
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button
            className="icon-button"
            aria-label="关闭提示"
            onClick={clearError}
          >
            <X size={17} />
          </button>
        </div>
      )}
      {ready ? (
        <main>
          {tab === "table" ? (
            setup || !current ? (
              <Setup
                existing={current?.config}
                onBack={current ? () => setSetup(false) : undefined}
                onSubmit={(config) => {
                  if (
                    current &&
                    current.stage !== "Hand Complete" &&
                    !confirm("当前牌局尚未结束，确定开始新牌局？")
                  )
                    return;
                  createGame(config);
                  if (!useApp.getState().error) {
                    setSetup(false);
                    window.scrollTo({ top: 0, behavior: "instant" });
                  }
                }}
              />
            ) : (
              <GameTable
                key={current.id}
                game={current}
                onSetup={() => setSetup(true)}
              />
            )
          ) : tab === "scan" ? (
            <Scan iterations={iterations} />
          ) : tab === "quick" ? (
            <Quick iterations={iterations} />
          ) : tab === "players" ? (
            <Profiles />
          ) : tab === "history" ? (
            <HistoryPage />
          ) : (
            <Settings />
          )}
        </main>
      ) : (
        <div className="loading-screen">
          <ChartNoAxesCombined size={35} />
          <p>{error ? "本地数据暂时无法恢复" : "正在恢复本地数据…"}</p>
          <button className="secondary" onClick={() => void load()}>
            重试恢复
          </button>
        </div>
      )}
      {ready && <HistoryEquityBackfill />}
      <nav className="bottom-nav" aria-label="主导航">
        {tabs.map((t) => (
          <button
            key={t.id}
            aria-current={tab === t.id ? "page" : undefined}
            className={tab === t.id ? "active" : ""}
            onClick={() => navigate(t.id)}
          >
            <t.icon size={22} strokeWidth={1.8} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
