import { calculateEquity, type EquityInput } from "../core/equity";
self.onmessage = (event: MessageEvent<EquityInput>) => {
  try {
    self.postMessage({ result: calculateEquity(event.data) });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
