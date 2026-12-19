import { describe, expect, it } from "vitest";
import type { Token } from "../../src/ts/jpvocab/engine";
import { unfamiliarityOf } from "../../src/ts/jpvocab/learning/color";

function token(surface: string, pos: Token["pos"] = "noun"): Token {
  return {
    surface,
    reading: "よみ",
    pos,
    gloss: "gloss",
    lemma: null,
    jlpt: null,
    blankable: pos !== "particle",
  };
}

const scores: Record<string, number> = {
  駅: 100,
  本: 10,
  水: 55,
  は: 90,
  シャツ: 90,
};
const lookup = {
  getScore: (k: string): number => scores[k] ?? 50,
  hasScore: (k: string): boolean => k in scores,
};

describe("jpvocab familiarity color", () => {
  it("maps the score range to 0..1", () => {
    expect(unfamiliarityOf(token("本"), lookup)).toBe(0);
    expect(unfamiliarityOf(token("水"), lookup)).toBe(0.5);
    expect(unfamiliarityOf(token("駅"), lookup)).toBe(1);
  });

  it("skips words without a score", () => {
    expect(unfamiliarityOf(token("猫"), lookup)).toBeUndefined();
  });

  it("skips untracked words", () => {
    expect(unfamiliarityOf(token("は", "particle"), lookup)).toBeUndefined();
    expect(unfamiliarityOf(token("シャツ"), lookup)).toBeUndefined();
  });
});
