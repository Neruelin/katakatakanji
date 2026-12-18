import { describe, expect, it } from "vitest";
import type { Token } from "../../src/ts/jpvocab/engine";
import { getGlossInfo } from "../../src/ts/jpvocab/gloss";
import { foldPunctuation } from "../../src/ts/jpvocab/punctuation";

function token(
  surface: string,
  pos: Token["pos"],
  gloss: string | null = null,
): Token {
  return {
    surface,
    reading: surface,
    pos,
    gloss,
    lemma: null,
    jlpt: null,
    blankable: false,
  };
}

const tokens = [
  token("「", "punct"),
  token("駅", "noun", "station"),
  token("、", "punct"),
  token("は", "particle"),
  token("。", "punct"),
  token("！", "punct"),
];

describe("foldPunctuation", () => {
  it("types every token with punctuation on", () => {
    expect(foldPunctuation(tokens, true).map((t) => t.tokenIndex)).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
  });

  it("folds punctuation into the words around it with punctuation off", () => {
    expect(foldPunctuation(tokens, false)).toEqual([
      { tokenIndex: 1, leading: "「", trailing: "、" },
      { tokenIndex: 3, leading: "", trailing: "。！" },
    ]);
  });

  it("types a punctuation only sentence", () => {
    expect(foldPunctuation([token("。", "punct")], false)).toHaveLength(1);
  });
});

describe("getGlossInfo", () => {
  const word = {
    token: {
      surface: "飲みます",
      reading: "のみます",
      gloss: "drink (polite)",
      lemma: "飲む",
    },
    display: { isBlank: false },
  };

  it("shows the gloss, reading and dictionary form", () => {
    expect(getGlossInfo(word, false)).toEqual({
      surface: "飲みます",
      reading: "のみます",
      gloss: "drink (polite)",
      lemma: "飲む",
    });
  });

  it("hides an unsolved blank, shows a solved one", () => {
    const blank = { ...word, display: { isBlank: true } };
    expect(getGlossInfo(blank, false)).toBe(null);
    expect(getGlossInfo(blank, true)?.gloss).toBe("drink (polite)");
  });

  it("shows nothing without a gloss, no lemma when it is the surface", () => {
    expect(
      getGlossInfo({ ...word, token: { ...word.token, gloss: null } }, false),
    ).toBe(null);
    expect(
      getGlossInfo(
        { ...word, token: { ...word.token, lemma: "飲みます" } },
        false,
      )?.lemma,
    ).toBe(null);
  });
});
