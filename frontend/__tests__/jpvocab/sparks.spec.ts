import { describe, expect, it } from "vitest";
import {
  isPenalty,
  SPARK_CONFIG,
  sparkKeyframes,
} from "../../src/ts/jpvocab/sparks";

describe("jpvocab sparks", () => {
  it("rises, then falls below its start, fading out", () => {
    const frames = sparkKeyframes(-Math.PI / 2, 100);
    expect(frames).toHaveLength(SPARK_CONFIG.steps + 1);
    expect(frames[0]).toEqual({ x: 0, y: 0, opacity: 1 });
    const minY = Math.min(...frames.map((f) => f.y));
    expect(minY).toBeLessThan(0);
    const last = frames.at(-1);
    expect(last?.y).toBeGreaterThan(0);
    expect(last?.opacity).toBe(0);
  });

  it("moves sideways with the angle", () => {
    expect(sparkKeyframes(-Math.PI / 4, 100).at(-1)?.x).toBeGreaterThan(0);
    expect(sparkKeyframes((-3 * Math.PI) / 4, 100).at(-1)?.x).toBeLessThan(0);
  });

  it("is red for penalties, green for rewards", () => {
    expect(isPenalty("hint")).toBe(true);
    expect(isPenalty("slow")).toBe(true);
    expect(isPenalty("clean")).toBe(false);
  });
});
