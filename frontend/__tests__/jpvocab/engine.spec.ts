import { describe, expect, it } from "vitest";
import {
  buildDisplay,
  createMatcher,
  selectBlanks,
  type Token,
} from "../../src/ts/jpvocab/engine";

function typeRomaji(target: string, romaji: string): string {
  const matcher = createMatcher(target);
  for (const key of romaji) {
    if (!matcher.feed(key).accepted) return `rejected ${key}`;
  }
  return matcher.state().kanaDone;
}

function token(surface: string, reading: string, blankable = true): Token {
  return {
    surface,
    reading,
    pos: blankable ? "noun" : "particle",
    gloss: blankable ? "gloss" : null,
    lemma: null,
    jlpt: blankable ? "N5" : null,
    blankable,
  };
}

describe("jpvocab engine", () => {
  describe("matcher", () => {
    it("completes kana as the romaji resolves", () => {
      expect(typeRomaji("のみます", "nomimasu")).toEqual("のみます");
      expect(typeRomaji("のみます", "nomi")).toEqual("のみ");
    });
    it("accepts spelling variants", () => {
      expect(typeRomaji("しゃしん", "shashinn")).toEqual("しゃしん");
      expect(typeRomaji("しゃしん", "syasin")).toEqual("しゃしん");
      expect(typeRomaji("まっています", "matteimasu")).toEqual("まっています");
    });
    it("matches katakana and punctuation", () => {
      expect(typeRomaji("コーヒー", "ko-hi-")).toEqual("コーヒー");
      expect(typeRomaji("。", ".")).toEqual("。");
    });
    it("rejects keys that fit no spelling", () => {
      expect(typeRomaji("えき", "ek")).toEqual("え");
      expect(typeRomaji("えき", "w")).toEqual("rejected w");
    });
  });

  describe("blanks", () => {
    const tokens = [
      token("私", "わたし"),
      token("は", "は", false),
      token("駅", "えき"),
      token("で", "で", false),
      token("友達", "ともだち"),
    ];
    it("only blanks content words", () => {
      const blanks = selectBlanks(tokens, { interval: 1, jitter: 0, seed: 1 });
      expect(blanks.map((b) => b.mode !== "normal")).toEqual([
        true,
        false,
        true,
        false,
        true,
      ]);
    });
    it("shows kanji with furigana when not blank", () => {
      const display = buildDisplay({ tokens });
      expect(display[0]?.furigana).toEqual("わたし");
      expect(display[0]?.isBlank).toEqual(false);
    });
  });
});
