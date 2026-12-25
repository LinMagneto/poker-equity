import { useEffect, useRef, useState } from "react";
import {
  ScanLine,
  ImagePlus,
  Undo2,
  ArrowRight,
  X,
  Check,
  ShieldCheck,
} from "lucide-react";
import { compact, cardLabel } from "../core/cards";
import { CardSlots } from "./Cards";
import { useEquity } from "./Equity";
import {
  emptyHand,
  readScan,
  stableFrames,
  targetSize,
  type Hand,
  type Readout,
  type Target,
} from "../scanner/scan";
import type { Detection } from "../scanner/vision";
import "./scan.css";

const counts = [2, 3, 4, 5, 6, 7, 8, 9, 10];
function EquityRows({ hand, iterations }: { hand: Hand; iterations: number }) {
  const hero = compact(hand.hero),
    board = compact(hand.board);
  const ready =
    hero.length === 2 &&
    (board.length === 0 ||
      (board.length >= 3 && !hand.board.slice(0, board.length).includes(null)));
  const { result, loading, error } = useEquity(
    ready
      ? { hero, board, opponents: counts.map(() => []), dead: [], iterations }
      : null,
  );
  return (
    <section className="panel scan-equities">
      <div className="section-head">
        <h2>随机对手权益</h2>
        <span className="muted">{loading ? "计算中…" : "人数含自己"}</span>
      </div>
      {!ready || error ? (
        <p className="muted">
          {error ||
            (hero.length !== 2
              ? "录入两张手牌后，同时显示 2–10 人局权益。"
              : "请补齐前面的公共牌。")}
        </p>
      ) : (
        <div className="scan-bars">
          {counts.map((n) => {
            const eq = result?.subsetEquities?.[(1 << (n - 1)) - 1];
            return (
              <div key={n}>
                <span>{n} 人</span>
                <i>
                  <b style={{ width: (eq ?? 0) * 100 + "%" }} />
                </i>
                <strong>
                  {eq == null ? "—" : (eq * 100).toFixed(1) + "%"}
                </strong>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
type Source = { file?: File; target: Target };
function Capture({
  source,
  hand,
  close,
  accept,
}: {
  source: Source;
  hand: Hand;
  close: (error?: string) => void;
  accept: (next: Hand, msg: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<Readout>({
    hint: source.file ? "正在读取照片…" : "正在打开后置摄像头…",
  });
  const [boxes, setBoxes] = useState<Detection[]>([]);
  const [aspect, setAspect] = useState(1.65);
  const [size, setSize] = useState([1, 1]);
  const [elapsed, setElapsed] = useState(0);
  const { file, target } = source;
  const count = targetSize(hand, target);
  const title = target === "hero" ? "手牌" : "公共牌";
  useEffect(() => {
    let disposed = false,
      timer = 0,
      deadline = 0,
      stream: MediaStream | undefined,
      worker: Worker | undefined,
      url = "";
    const v = video.current!,
      frame = canvas.current!,
      ctx = frame.getContext("2d", { willReadFrequently: true })!;
    const stable = stableFrames();
    let started = performance.now(),
      lastTime = -1;
    function stop() {
      if (disposed) return;
      disposed = true;
      window.clearTimeout(timer);
      window.clearTimeout(deadline);
      stream?.getTracks().forEach((track) => track.stop());
      v.srcObject = null;
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
    }
    function exit(msg?: string) {
      if (disposed) return;
      stop();
      close(msg);
    }
    function hidden() {
      if (document.hidden) exit("扫描已暂停，摄像头已关闭。");
    }
    function leave() {
      exit();
    }
    // Limit processing to the visible frame. Portrait videos use a horizontal
    // center crop to keep the card indices as large as possible.
    function send(
      input: HTMLVideoElement | HTMLImageElement,
      w: number,
      h: number,
    ) {
      const ratio = file ? w / h : target === "hero" ? 1.25 : 1.85;
      const sw = Math.min(w, h * ratio),
        sh = Math.min(h, w / ratio);
      const scale = Math.min(1, 1440 / Math.max(sw, sh));
      frame.width = Math.round(sw * scale);
      frame.height = Math.round(sh * scale);
      setAspect(frame.width / frame.height);
      setSize([frame.width, frame.height]);
      ctx.drawImage(
        input,
        (w - sw) / 2,
        (h - sh) / 2,
        sw,
        sh,
        0,
        0,
        frame.width,
        frame.height,
      );
      const image = ctx.getImageData(0, 0, frame.width, frame.height);
      worker!.postMessage(image, [image.data.buffer]);
    }
    function tick() {
      if (disposed) return;
      if (v.readyState < 2 || !v.videoWidth || v.currentTime === lastTime) {
        timer = window.setTimeout(tick, 90);
        return;
      }
      lastTime = v.currentTime;
      try {
        send(v, v.videoWidth, v.videoHeight);
      } catch {
        exit("画面读取中断，请重试或从相册选图。");
      }
    }
    async function open() {
      try {
        worker = new Worker(
          new URL("../workers/scan.worker.ts", import.meta.url),
          { type: "module" },
        );
        worker.onerror = () => exit("无法启动识别，请刷新后重试或手动点牌。");
        worker.onmessage = ({
          data,
        }: {
          data: { detections: Detection[]; error?: string };
        }) => {
          if (disposed) return;
          if (data.error) {
            exit(data.error);
            return;
          }
          const cards = data.detections.map((d) => d.card);
          const result = readScan(hand, target, cards);
          const ms = Math.round(performance.now() - started);
          setElapsed(ms);
          setBoxes(data.detections);
          setStatus(result);
          if (!file && stable(cards, !!result.next) && result.next) {
            stop();
            accept(
              result.next,
              "已识别 " +
                cards.length +
                " 张" +
                title +
                " · " +
                (ms / 1000).toFixed(1) +
                " 秒",
            );
          } else if (!file) timer = window.setTimeout(tick, 155);
        };
        if (file) {
          const photo = new Image();
          url = URL.createObjectURL(file);
          photo.src = url;
          await photo.decode();
          if (!disposed) send(photo, photo.naturalWidth, photo.naturalHeight);
        } else {
          if (!navigator.mediaDevices?.getUserMedia) {
            exit("摄像头不可用，请通过 HTTPS 打开或从相册选图。");
            return;
          }
          const input = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
          });
          if (disposed) {
            input.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = input;
          input
            .getVideoTracks()[0]
            ?.addEventListener(
              "ended",
              () => exit("摄像头已断开，请重新扫描。"),
              { once: true },
            );
          v.srcObject = input;
          await v.play();
          if (disposed) return;
          started = performance.now();
          deadline = window.setTimeout(
            () =>
              exit(
                "未能稳定识别。请靠近一点，让牌平放、分开，或直接点牌录入。",
              ),
            20000,
          );
          tick();
        }
      } catch (e) {
        exit(
          file
            ? "无法读取照片，请换一张或手动点牌。"
            : e instanceof DOMException && e.name === "NotAllowedError"
              ? "摄像头权限未开启，可从相册选图或手动点牌。"
              : "摄像头暂不可用，可从相册选图或手动点牌。",
        );
      }
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leave);
    void open();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leave);
    };
  }, [source]);
  const proposal = status.next ?? status.skip ?? status.partial;
  return (
    <div
      className="scan-capture"
      role="dialog"
      aria-modal="true"
      aria-label={"识别" + title}
    >
      <div className="scan-window">
        <div className="row">
          <h2>
            {title} · 对准 {count} 张牌
          </h2>
          <button
            className="icon-button"
            aria-label="取消扫描"
            onClick={() => close()}
          >
            <X />
          </button>
        </div>
        <div
          className="scan-view"
          style={{
            aspectRatio: aspect,
            width: "min(100%, " + aspect * 51 + "dvh)",
          }}
        >
          <video ref={video} playsInline muted autoPlay hidden={!!file} />
          <canvas ref={canvas} hidden={!file} />
          <svg viewBox={"0 0 " + size.join(" ")}>
            {boxes.map(({ outline, card }, i) => (
              <polygon
                key={i}
                points={outline.map((p) => p.x + "," + p.y).join(" ")}
                fill="none"
                stroke={card === null ? "#ffd475" : "#55f39a"}
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </div>
        <div className="scan-labels">
          {boxes.map(({ card }, i) => (
            <b className={card === null ? "unsure" : ""} key={i}>
              {card === null ? "?" : cardLabel(card)}
            </b>
          ))}
        </div>
        <p aria-live="polite">
          {file && status.next ? "请核对识别结果" : status.hint}
        </p>
        <p className="muted">
          {elapsed
            ? (elapsed < 100
                ? elapsed + " 毫秒"
                : (elapsed / 1000).toFixed(1) + " 秒") + " · "
            : ""}
          深色桌面上正放白底牌，露出完整牌角
        </p>
        {proposal && (file || !status.next) && (
          <button
            className="primary wide"
            onClick={() =>
              accept(
                proposal,
                status.partial
                  ? "已保留读出的牌，请点空位补录。"
                  : "已录入" + title,
              )
            }
          >
            <Check size={18} />
            {status.partial ? "保留已识别的牌，手动补齐" : "使用这组牌"}
          </button>
        )}
        <button className="secondary wide" onClick={() => close()}>
          返回手动选牌
        </button>
      </div>
    </div>
  );
}

export function Scan({ iterations }: { iterations: number }) {
  const [hands, setHands] = useState<Hand[]>([emptyHand()]);
  const hand = hands[hands.length - 1];
  const [source, setSource] = useState<Source>();
  const [message, setMessage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const [override, setOverride] = useState<Target>();
  const target = override ?? (compact(hand.hero).length < 2 ? "hero" : "board");
  const count = targetSize(hand, target);
  const used = compact([...hand.hero, ...hand.board]);
  const done = used.length === 7;
  const label =
    target === "hero"
      ? "手牌"
      : count === 3
        ? "翻牌"
        : count === 4
          ? "转牌"
          : "河牌";
  function apply(next: Hand, msg = "") {
    setHands((prev) => [...prev.slice(-30), next]);
    setOverride(undefined);
    setSource(undefined);
    setMessage(msg);
  }
  return (
    <div className="page scan-page">
      <div className="page-title">
        <div>
          <h1>
            AI 扫牌 <span className="badge accent">测试版</span>
          </h1>
        </div>
        <button
          className="icon-button"
          aria-label="撤销上一步"
          disabled={hands.length === 1}
          onClick={() => {
            setHands(hands.slice(0, -1));
            setOverride(undefined);
            setMessage("");
          }}
        >
          <Undo2 size={18} />
        </button>
      </div>
      <section className="panel scan-cards">
        <div className="scan-hero">
          <div className="section-head">
            <h2>我的手牌</h2>
            <span className="muted">点牌修改</span>
          </div>
          <CardSlots
            title="手牌"
            cards={hand.hero}
            used={used}
            onChange={(hero) => apply({ ...hand, hero })}
          />
        </div>
        <div className="divider" />
        <div className="section-head">
          <h2>公共牌</h2>
          <span className="muted">{compact(hand.board).length} / 5</span>
        </div>
        <CardSlots
          title="公共牌"
          cards={hand.board}
          pauseAt={targetSize(hand, "board")}
          used={used}
          onChange={(board) => apply({ ...hand, board })}
        />
      </section>
      {message && (
        <p className="scan-message" role="status">
          {message}
        </p>
      )}
      {!done && (
        <div className="scan-actions">
          <button className="primary" onClick={() => setSource({ target })}>
            <ScanLine size={22} />
            扫描{label} · {count} 张
          </button>
          <button className="secondary" onClick={() => file.current?.click()}>
            <ImagePlus size={18} />
            相册
          </button>
          <input
            ref={file}
            hidden
            type="file"
            accept="image/*"
            onChange={(e) => {
              const image = e.target.files?.[0];
              if (image) setSource({ target, file: image });
              e.target.value = "";
            }}
          />
        </div>
      )}
      <div className="row scan-tools">
        {compact(hand.hero).length < 2 && compact(hand.board).length < 5 ? (
          <button
            className="text-button"
            onClick={() => setOverride(target === "hero" ? "board" : "hero")}
          >
            {target === "hero" ? "先扫公共牌" : "切回手牌"}
          </button>
        ) : (
          <span className="muted">
            {done ? "牌面已齐" : "请框住全部公共牌"}
          </span>
        )}
        <button
          className={done ? "primary" : "text-button"}
          disabled={!used.length}
          onClick={() => apply(emptyHand())}
        >
          下一局 <ArrowRight size={16} />
        </button>
      </div>
      <EquityRows hand={hand} iterations={iterations} />
      <p className="muted scan-note">
        <ShieldCheck size={15} />{" "}
        仅本机识别，不上传、不保存影像。测试版适合分开放置的白底牌，请核对结果。扫牌记录与完整牌桌独立。
      </p>
      {source && (
        <Capture
          source={source}
          hand={hand}
          close={(error) => {
            setMessage(error ?? "");
            setSource(undefined);
          }}
          accept={apply}
        />
      )}
    </div>
  );
}
