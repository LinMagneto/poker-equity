import { describe, expect, it } from "vitest";
import { readScan, emptyHand, stableFrames, targetSize } from "./scan";
describe("扫牌", () => {
  const hand = readScan(emptyHand(), "hero", [0, 1]).next!;
  const flop = readScan(hand, "board", [2, 3, 4]).next!;
  it("只追加新牌，重新摆放不影响牌面", () => {
    expect(targetSize(flop, "board")).toBe(4);
    const turn = readScan(flop, "board", [4, 5, 2, 3]).next!;
    expect(turn.board).toEqual([2, 3, 4, 5, null]);
    expect(readScan(turn, "board", [3, 4, 2, 5, 6]).next!.board).toEqual([
      2, 3, 4, 5, 6,
    ]);
    expect(flop.board).toEqual([2, 3, 4, null, null]);
  });
  it("拒绝重复、覆盖、数量错误和缺失", () => {
    for (const cards of [
      [1, 2, 3, 4],
      [2, 3, 4, 4],
      [2, 3, 5, 6],
      [2, 3, 4],
      [2, 3, 4, null],
      [2, 3, 4, 5, 6, 7],
    ]) {
      const result = readScan(flop, "board", cards);
      expect(result.next ?? result.partial ?? result.skip).toBeUndefined();
    }
    expect(readScan(flop, "hero", [4, 3]).next).toBeUndefined();
  });
  it("跳街和部分结果仅手动确认", () => {
    expect(readScan(hand, "board", [3, 4, 6, 5, 7]).skip?.board).toEqual([
      3, 4, 6, 5, 7,
    ]);
    const result = readScan(hand, "board", [3, null, 6]);
    expect(result.next).toBeUndefined();
    expect(result.partial?.board).toEqual([3, null, 6, null, null]);
    expect(readScan(result.partial!, "board", [3, 4, 6]).next?.board).toEqual([
      3,
      4,
      6,
      null,
      null,
    ]);
  });
  it("连续三帧相同且合法才接受", () => {
    const stable = stableFrames();
    expect(stable([0, 1], true)).toBe(false);
    expect(stable([0, 1], true)).toBe(false);
    expect(stable([0, 1], false)).toBe(false);
    expect(stable([0, 1], true)).toBe(false);
    expect(stable([0, 2], true)).toBe(false);
    expect(stable([0, 2], true)).toBe(false);
    expect(stable([0, 2], true)).toBe(true);
  });
});
