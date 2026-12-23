import { useEffect, useRef, useReducer } from "react";
import { equityInputForGame, equityStreet } from "../core/analysis";
import { STREETS } from "../core/game";
import type { EquityInput } from "../core/equity";
import { useApp } from "../store/app";

/** Complete snapshots a player advanced past before the foreground worker returned. */
export function HistoryEquityBackfill() {
  const { history, iterations, historyEquity } = useApp();
  const skipped = useRef(new WeakSet<object>());
  const attempted = useRef(new Set<string>());
  const [, retryNext] = useReducer((n) => n + 1, 0);
  let job:
    | {
        id: string;
        street: (typeof STREETS)[number];
        key: string;
        input: EquityInput;
      }
    | undefined;
  for (const entry of history) {
    if (skipped.current.has(entry)) continue;
    for (const street of STREETS) {
      if (entry.game.equities[street]) continue;
      const input = [...entry.frames]
        .reverse()
        .map((frame) => equityInputForGame(frame, iterations))
        .find(
          (value): value is EquityInput =>
            value !== null && equityStreet(value) === street,
        );
      const key = entry.game.id + ":" + street + ":" + JSON.stringify(input);
      if (input && !attempted.current.has(key)) {
        job = { id: entry.game.id, street, key, input };
        break;
      }
    }
    if (job) break;
    skipped.current.add(entry);
  }
  const key = job?.key;
  useEffect(() => {
    if (!job) return;
    const { id, street, key, input } = job;
    const worker = new Worker(
      new URL("../workers/equity.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (e) => {
      attempted.current.add(key);
      if (e.data.result) historyEquity(id, street, e.data.result);
      else retryNext();
      worker.terminate();
    };
    worker.onerror = () => {
      attempted.current.add(key);
      worker.terminate();
      retryNext();
    };
    worker.postMessage(input);
    return () => worker.terminate();
  }, [key, historyEquity]);
  return null;
}
