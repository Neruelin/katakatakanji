import { describe, expect, it } from "vitest";
import type { Story } from "../../src/ts/jpvocab/engine";
import { pickStory } from "../../src/ts/jpvocab/state";

function story(
  id: string,
  level: Story["level"],
  style?: Story["style"],
): Story {
  return { id, level, title: id, titleEn: id, style, sentences: [] };
}

const all = [
  story("n5-01", "N5"),
  story("n5-02", "N5"),
  story("n4-01", "N4"),
  story("c-n5-01", "N5", "casual"),
];
const polite = (
  level: Story["level"],
): { level: Story["level"]; style: "polite" } => ({ level, style: "polite" });

describe("jpvocab story pick", () => {
  it("picks a story of the level", () => {
    expect(pickStory(all, polite("N4"), undefined, () => 0)?.id).toBe("n4-01");
    expect(pickStory(all, polite("N5"), undefined, () => 0.99)?.id).toBe(
      "n5-02",
    );
  });

  it("avoids the previous story when the level has another", () => {
    expect(pickStory(all, polite("N5"), "n5-01", () => 0)?.id).toBe("n5-02");
    expect(pickStory(all, polite("N4"), "n4-01", () => 0)?.id).toBe("n4-01");
  });

  it("is undefined for a level without stories", () => {
    expect(pickStory(all, polite("N3"), undefined)).toBeUndefined();
  });

  it("filters by style, absent style is polite", () => {
    expect(
      pickStory(all, { level: "N5", style: "casual" }, undefined, () => 0)?.id,
    ).toBe("c-n5-01");
    expect(
      pickStory(all, { level: "N4", style: "casual" }, undefined),
    ).toBeUndefined();
  });
});
