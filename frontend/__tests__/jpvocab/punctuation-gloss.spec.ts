import { describe, expect, it } from "vitest";
import type { Token } from "../../src/ts/jpvocab/engine";
import { getGlossInfo, placeGlossPopup } from "../../src/ts/jpvocab/gloss";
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

describe("placeGlossPopup", () => {
  const popup = { width: 100, height: 40 };

  it("goes centered above the word", () => {
    const word = { left: 200, top: 300, bottom: 340, width: 50 };
    expect(placeGlossPopup(word, popup, 1000)).toEqual({
      left: 225,
      top: 254,
      above: true,
    });
  });

  it("goes below without room above, inside the viewport", () => {
    const word = { left: 0, top: 10, bottom: 50, width: 20 };
    expect(placeGlossPopup(word, popup, 1000)).toEqual({
      left: 56,
      top: 56,
      above: false,
    });
  });
});
