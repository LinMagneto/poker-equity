import { advise, type AdviceInput } from "../core/advisor";
import { review, type Entry } from "../core/review";
type Job =
  | { input: AdviceInput }
  | { entries: Entry[]; history: Pick<Entry, "game">[]; summary: boolean };
self.onmessage = ({ data }: { data: Job }) => {
  try {
    if ("input" in data) {
      self.postMessage({ result: advise(data.input) });
      return;
    }
    let count = 0,
      gap = 0,
      skipped = 0,
      done = 0;
    for (const entry of data.entries) {
      const report = review(entry, data.history);
      if (!data.summary) {
        self.postMessage({ report });
        return;
      }
      count += report.rows.length;
      skipped += report.skipped;
      gap += report.gap / entry.game.config.bb;
      self.postMessage({ summary: { count, gap, skipped, done: ++done } });
    }
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
